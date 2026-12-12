import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import { Prisma } from '@prisma/client';
import { RlsContextService } from '../auth/rls-context.service';
import type { AuthUser } from '../auth/auth.types';
import { BranchRolePolicy } from '../authorization/branch-role.policy';
import { STAFF_ROLES } from '../authorization/roles';
import { OccupancyService } from '../occupancy/occupancy.service';
import { generateMemberCode } from '../common/member-code';
import { InvoicesService, type InvoiceView } from '../billing/invoices.service';
import { SeatBillingService } from '../billing/seat-billing.service';
import { summarizeUnpaidOrders, unpaidOrdersArgs, type UnpaidOrdersView } from '../billing/unpaid-orders';
import type { ActiveSessionsQuery, CheckInDto, GuestDto, ManualCloseDto, VoidDto } from './seat-sessions.schemas';

type Tx = Prisma.TransactionClient;

const customerSelect = {
  id: true,
  full_name: true,
  phone: true,
  member_code: true,
  is_guest: true,
} satisfies Prisma.usersSelect;

const sessionSelect = {
  id: true,
  branch_id: true,
  seating_type: true,
  status: true,
  started_at: true,
  ended_at: true,
  closed_at: true,
  close_type: true,
  close_reason: true,
  void_reason: true,
  users_seat_sessions_customer_id_organization_idTousers: { select: customerSelect },
  memberships: { select: { id: true, ends_on: true } },
  orders: unpaidOrdersArgs,
} satisfies Prisma.seat_sessionsSelect;

type CustomerRow = Prisma.usersGetPayload<{ select: typeof customerSelect }>;
type SessionRow = Prisma.seat_sessionsGetPayload<{ select: typeof sessionSelect }>;

/** Phiên ngồi trả cho client. */
export interface SeatSessionView {
  id: string;
  branchId: string;
  seatingType: 'laptop' | 'no_laptop';
  status: 'active' | 'closed' | 'void';
  startedAt: Date;
  endedAt: Date | null;
  closedAt: Date | null;
  closeType: 'normal' | 'manual' | null;
  closeReason: string | null;
  voidReason: string | null;
  customer: {
    id: string;
    fullName: string | null;
    phone: string | null;
    memberCode: string;
    isGuest: boolean;
  };
  /** Gói tháng gắn lúc check-in (phủ cả phiên); `endsOn` dạng YYYY-MM-DD, tính cả ngày cuối. */
  membership: { id: string; endsOn: string } | null;
  /** Đơn canteen gắn vào phiên chưa thanh toán (thu ở Quầy bán hàng); quầy check-out chỉ cảnh báo. */
  unpaidOrders: UnpaidOrdersView;
}

/** Phiên vừa đóng kèm hóa đơn (check-out, đóng thủ công). Hủy phiên thì không có hóa đơn. */
export interface ClosedSessionView extends SeatSessionView {
  invoice: InvoiceView | null;
}

function toView(row: SessionRow): SeatSessionView {
  const customer = row.users_seat_sessions_customer_id_organization_idTousers;
  return {
    id: row.id,
    branchId: row.branch_id,
    seatingType: row.seating_type,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    closedAt: row.closed_at,
    closeType: row.close_type,
    closeReason: row.close_reason,
    voidReason: row.void_reason,
    customer: {
      id: customer.id,
      fullName: customer.full_name,
      phone: customer.phone,
      memberCode: customer.member_code,
      isGuest: customer.is_guest,
    },
    membership: row.memberships
      ? { id: row.memberships.id, endsOn: row.memberships.ends_on.toISOString().slice(0, 10) }
      : null,
    unpaidOrders: summarizeUnpaidOrders(row.orders),
  };
}

/**
 * B. Check-in/check-out tại quầy. Nhân viên quét mã thành viên của khách (hoặc tạo khách vãng lai),
 * mở phiên; khi khách về thì đóng phiên. Chỗ trống = sức chứa − số phiên đang mở.
 *
 * Phân quyền: nhân viên/quản lý/chủ có vai trò ở chi nhánh (toàn chuỗi thì mọi chi nhánh).
 * - Route có :branchId: guard kiểm tra trước (@RequireRole trong controller).
 * - Route theo :id của phiên: guard chỉ chặn người không có vai trò nhân viên nào; closeActive() kiểm tra
 *   chi nhánh của phiên sau khi tải.
 * RLS là lớp bảo vệ chính: không thấy chi nhánh/phiên của tổ chức khác, không thấy phiên của chi nhánh
 * không được giao (nên báo 404), không ghi phiên ở chi nhánh không được giao.
 *
 * Giờ: mọi mốc thời gian lấy từ now() của DB trong giao dịch (giờ máy chủ), nên
 * ended_at >= started_at luôn đúng dù đồng hồ của các instance API lệch nhau.
 *
 * Tính tiền (phân hệ C): check-in gắn gói tháng còn hiệu lực (membership_id) để quầy thấy ngay khách có gói;
 * check-out và đóng thủ công tách phiên thành đoạn, ghi seat_session_segments và lập hóa đơn trong cùng
 * giao dịch (SeatBillingService). Hủy phiên không tính tiền.
 */
@Injectable()
export class SeatSessionsService {
  constructor(
    private readonly rls: RlsContextService,
    private readonly occupancy: OccupancyService,
    private readonly authorization: AuthorizationService,
    private readonly billing: SeatBillingService,
    private readonly invoices: InvoicesService,
  ) {}

  /** Mở phiên ngồi. Hết chỗ hoặc khách đang có phiên mở thì báo 409. */
  async checkIn(user: AuthUser, branchId: string, dto: CheckInDto): Promise<SeatSessionView> {
    const session = await this.rls.run(async (tx) => {
      await this.assertBranchExists(tx, branchId);
      const customer = dto.memberCode
        ? await this.findCustomerByMemberCode(tx, dto.memberCode)
        : await this.findOrCreateGuest(tx, user, dto.guest!);
      await this.assertNoOpenSession(tx, customer.id);

      // Khóa theo chi nhánh đến hết giao dịch: hai quầy check-in cùng lúc vào chỗ cuối cùng
      // thì một bên phải chờ bên kia commit rồi mới đếm, nên không vượt sức chứa.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 0))`;
      const [occupancy] = await tx.$queryRaw<{ free_seats: number }[]>`
        SELECT free_seats FROM app.branch_occupancy() WHERE branch_id = ${branchId}::uuid`;
      if (!occupancy || occupancy.free_seats <= 0) {
        throw new ConflictException('Chi nhánh đã hết chỗ.');
      }

      const now = await this.dbNow(tx);
      // Gói còn hiệu lực lúc vào thì phủ cả phiên. Mua gói khi đang ngồi thì phiên này vẫn tính tiền.
      const membership = await this.billing.findActiveMembership(tx, customer.id, now);
      try {
        return await tx.seat_sessions.create({
          data: {
            organization_id: user.organizationId,
            branch_id: branchId,
            customer_id: customer.id,
            seating_type: dto.seatingType,
            membership_id: membership?.id ?? null,
            started_at: now,
            opened_by: user.id,
          },
          select: sessionSelect,
        });
      } catch (error) {
        // uq_seat_sessions_one_active: quầy khác vừa mở phiên cho cùng khách.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('Khách đang có phiên mở.');
        }
        throw error;
      }
    });
    await this.occupancy.publishChange(user.organizationId);
    return toView(session);
  }

  /** Các phiên đang mở ở chi nhánh, cũ nhất trước. Lọc theo mã thành viên khi quét QR lúc khách về. */
  async listActive(branchId: string, query: ActiveSessionsQuery): Promise<SeatSessionView[]> {
    const rows = await this.rls.run(async (tx) => {
      await this.assertBranchExists(tx, branchId);
      return tx.seat_sessions.findMany({
        where: {
          branch_id: branchId,
          status: 'active',
          ...(query.memberCode
            ? { users_seat_sessions_customer_id_organization_idTousers: { member_code: query.memberCode } }
            : {}),
        },
        orderBy: { started_at: 'asc' },
        select: sessionSelect,
      });
    });
    return rows.map(toView);
  }

  /** Check-out bình thường: khách về lúc này. Lập hóa đơn phiên ngồi. */
  checkOut(user: AuthUser, sessionId: string): Promise<ClosedSessionView> {
    return this.closeActive(user, sessionId, true, (now) => ({
      status: 'closed',
      ended_at: now,
      closed_at: now,
      close_type: 'normal',
      closed_by: user.id,
    }));
  }

  /**
   * Đóng phiên khách quên check-out. Giờ rời do nhân viên ước tính, không sớm hơn giờ vào.
   * Vẫn lập hóa đơn tính đến giờ rời ước tính (khách còn nợ thì hóa đơn ở trạng thái chưa thu).
   */
  manualClose(user: AuthUser, sessionId: string, dto: ManualCloseDto): Promise<ClosedSessionView> {
    return this.closeActive(user, sessionId, true, (now, session) => {
      const endedAt = dto.endedAt ? new Date(dto.endedAt) : now;
      if (endedAt > now) {
        throw new BadRequestException('Giờ rời không được ở tương lai.');
      }
      if (endedAt < session.started_at) {
        throw new BadRequestException('Giờ rời không được sớm hơn giờ vào.');
      }
      return {
        status: 'closed',
        ended_at: endedAt,
        closed_at: now,
        close_type: 'manual',
        close_reason: dto.reason,
        closed_by: user.id,
      };
    });
  }

  /** Hủy phiên mở nhầm (nhầm khách, nhầm hình thức ngồi). Phiên hủy không tính tiền. */
  voidSession(user: AuthUser, sessionId: string, dto: VoidDto): Promise<ClosedSessionView> {
    return this.closeActive(user, sessionId, false, (now) => ({
      status: 'void',
      ended_at: now,
      voided_at: now,
      voided_by: user.id,
      void_reason: dto.reason,
    }));
  }

  /**
   * Chuyển một phiên đang mở sang trạng thái kết thúc (và lập hóa đơn nếu `bill`), rồi phát số chỗ mới.
   * Tính tiền lỗi (thiếu khung giờ/đơn giá) thì cả giao dịch bị hủy: phiên vẫn mở.
   */
  private async closeActive(
    user: AuthUser,
    sessionId: string,
    bill: boolean,
    changes: (now: Date, session: { started_at: Date }) => Prisma.seat_sessionsUncheckedUpdateManyInput,
  ): Promise<ClosedSessionView> {
    const result = await this.rls.run(async (tx) => {
      const current = await tx.seat_sessions.findFirst({
        where: { id: sessionId },
        select: { branch_id: true, status: true, started_at: true },
      });
      // RLS: phiên của chi nhánh không được giao hoặc của tổ chức khác thì không thấy.
      if (!current) {
        throw new NotFoundException('Không tìm thấy phiên ngồi.');
      }
      // Khách vẫn thấy phiên của chính mình (policy seat_sessions_select_own) nhưng không được đóng.
      await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, current.branch_id);
      if (current.status !== 'active') {
        throw new ConflictException('Phiên đã đóng hoặc đã hủy.');
      }
      const now = await this.dbNow(tx);
      // Điều kiện status = 'active' trong UPDATE: hai quầy đóng cùng lúc thì chỉ một bên thành công.
      const { count } = await tx.seat_sessions.updateMany({
        where: { id: sessionId, status: 'active' },
        data: changes(now, current),
      });
      if (count === 0) {
        throw new ConflictException('Phiên đã đóng hoặc đã hủy.');
      }
      const session = await tx.seat_sessions.findFirstOrThrow({
        where: { id: sessionId },
        select: { ...sessionSelect, organization_id: true, customer_id: true, membership_id: true },
      });
      let invoice: InvoiceView | null = null;
      if (bill) {
        const invoiceId = await this.billing.billSession(
          tx,
          { ...session, ended_at: session.ended_at! },
          user.id,
          now,
        );
        invoice = await this.invoices.findView(tx, invoiceId);
      }
      return { session, invoice };
    });
    await this.occupancy.publishChange(user.organizationId);
    return { ...toView(result.session), invoice: result.invoice };
  }

  /** Chi nhánh tồn tại trong tổ chức (404). Quyền ở chi nhánh đã được guard kiểm tra (@RequireRole). */
  private async assertBranchExists(tx: Tx, branchId: string): Promise<void> {
    const branch = await tx.branches.findFirst({ where: { id: branchId, deleted_at: null }, select: { id: true } });
    if (!branch) {
      throw new NotFoundException('Không tìm thấy chi nhánh.');
    }
  }

  private async findCustomerByMemberCode(tx: Tx, memberCode: string): Promise<CustomerRow> {
    const customer = await tx.users.findFirst({
      where: { member_code: memberCode, deleted_at: null },
      select: customerSelect,
    });
    if (!customer) {
      throw new NotFoundException('Không tìm thấy khách có mã thành viên này.');
    }
    return customer;
  }

  /**
   * Khách vãng lai: có số điện thoại thì dùng lại khách vãng lai cũ cùng số; số đó thuộc tài khoản
   * khách hàng thì báo nhân viên quét mã thành viên. Không có thì tạo mới với mã `BSM-…`.
   */
  private async findOrCreateGuest(tx: Tx, user: AuthUser, guest: GuestDto): Promise<CustomerRow> {
    if (guest.phone) {
      const existing = await tx.users.findFirst({
        where: { phone: guest.phone, deleted_at: null },
        select: customerSelect,
      });
      if (existing) {
        if (!existing.is_guest) {
          throw new ConflictException(
            'Số điện thoại này thuộc tài khoản khách hàng. Hãy quét mã thành viên của khách.',
          );
        }
        if (guest.fullName && guest.fullName !== existing.full_name) {
          return tx.users.update({
            where: { id: existing.id },
            data: { full_name: guest.fullName },
            select: customerSelect,
          });
        }
        return existing;
      }
    }
    return tx.users.create({
      data: {
        organization_id: user.organizationId,
        full_name: guest.fullName ?? null,
        phone: guest.phone ?? null,
        member_code: generateMemberCode(),
        is_guest: true,
      },
      select: customerSelect,
    });
  }

  /** Mỗi khách chỉ một phiên mở trong toàn tổ chức; báo rõ chi nhánh đang có phiên. */
  private async assertNoOpenSession(tx: Tx, customerId: string): Promise<void> {
    const [open] = await tx.$queryRaw<{ branch_id: string }[]>`
      SELECT branch_id FROM app.customer_active_session(${customerId}::uuid)`;
    if (open) {
      const branch = await tx.branches.findFirst({ where: { id: open.branch_id }, select: { name: true } });
      throw new ConflictException(`Khách đang có phiên mở tại ${branch?.name ?? 'một chi nhánh khác'}.`);
    }
  }

  /** now() của DB: thời điểm bắt đầu giao dịch, giống nhau cho mọi mốc trong một thao tác. */
  private async dbNow(tx: Tx): Promise<Date> {
    const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
    return now;
  }
}
