import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { RlsContextService } from '../auth/rls-context.service';
import { BranchRolePolicy } from '../authorization/branch-role.policy';
import { OWNER_ROLES } from '../authorization/roles';
import { isUniqueViolation } from '../common/prisma-errors';
import { localDate } from '../pricing/pricing.engine';
import type {
  CustomerHistoryQuery,
  CustomerInvoicesQuery,
  ListCustomersQuery,
  UpdateCustomerDto,
} from './accounts.schemas';

type Tx = Prisma.TransactionClient;

/**
 * Khách = khách vãng lai hoặc người có vai trò customer. Nhân viên đọc được vai trò customer nhờ policy
 * user_roles_select_staff_customer; vai trò nhân viên của người khác vẫn bị RLS ẩn, nên tài khoản chỉ là
 * nhân viên không lọt vào danh sách.
 */
const customerWhere = {
  OR: [{ is_guest: true }, { user_roles: { some: { role: 'customer', deleted_at: null } } }],
} satisfies Prisma.usersWhereInput;

/** Gói còn hiệu lực ngày `today` (cột date, 00:00 UTC). */
function activeMembershipWhere(today: Date) {
  return { status: 'active', starts_on: { lte: today }, ends_on: { gte: today } } satisfies Prisma.membershipsWhereInput;
}

function summarySelect(today: Date) {
  return {
    id: true,
    full_name: true,
    phone: true,
    email: true,
    member_code: true,
    is_guest: true,
    created_at: true,
    deleted_at: true,
    memberships_memberships_customer_id_organization_idTousers: {
      where: activeMembershipWhere(today),
      orderBy: { ends_on: 'desc' },
      take: 1,
      select: { id: true, ends_on: true },
    },
    // RLS: chỉ phiên ở chi nhánh người xem được xem.
    seat_sessions_seat_sessions_customer_id_organization_idTousers: {
      where: { status: { not: 'void' } },
      orderBy: { started_at: 'desc' },
      take: 1,
      select: { started_at: true },
    },
  } satisfies Prisma.usersSelect;
}

type SummaryRow = Prisma.usersGetPayload<{ select: ReturnType<typeof summarySelect> }>;

const branchSelect = { id: true, code: true, name: true } satisfies Prisma.branchesSelect;

const sessionSelect = {
  id: true,
  seating_type: true,
  status: true,
  started_at: true,
  ended_at: true,
  close_type: true,
  close_reason: true,
  void_reason: true,
  membership_id: true,
  branches: { select: branchSelect },
  invoices: {
    where: { status: { not: 'cancelled' } },
    orderBy: { created_at: 'desc' },
    take: 1,
    select: { id: true, code: true, total_amount: true, status: true },
  },
} satisfies Prisma.seat_sessionsSelect;

type SessionRow = Prisma.seat_sessionsGetPayload<{ select: typeof sessionSelect }>;

const invoiceSelect = {
  id: true,
  code: true,
  seat_session_id: true,
  membership_id: true,
  total_amount: true,
  status: true,
  paid_at: true,
  created_at: true,
  branches: { select: branchSelect },
} satisfies Prisma.invoicesSelect;

type InvoiceRow = Prisma.invoicesGetPayload<{ select: typeof invoiceSelect }>;

export interface BranchRef {
  id: string;
  code: string;
  name: string;
}

/** Một dòng trong danh sách khách hàng. */
export interface CustomerSummaryView {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  memberCode: string;
  isGuest: boolean;
  createdAt: Date;
  /** Thời điểm khóa (xóa mềm); null = đang hoạt động. */
  lockedAt: Date | null;
  /** Gói còn hiệu lực hôm nay (giờ Việt Nam); `endsOn` dạng YYYY-MM-DD, tính cả ngày cuối. */
  activeMembership: { id: string; endsOn: string } | null;
  /** Lần check-in gần nhất, chỉ tính chi nhánh người xem được xem (RLS). */
  lastVisitAt: Date | null;
}

export interface CustomerDetailView extends CustomerSummaryView {
  /** Phiên đang mở ở bất kỳ chi nhánh nào (qua app.customer_active_session: chỉ lộ chi nhánh và giờ vào). */
  activeSession: { branch: BranchRef; startedAt: Date } | null;
}

export interface CustomerSessionView {
  id: string;
  branch: BranchRef;
  seatingType: 'laptop' | 'no_laptop';
  status: 'active' | 'closed' | 'void';
  startedAt: Date;
  endedAt: Date | null;
  closeType: 'normal' | 'manual' | null;
  closeReason: string | null;
  voidReason: string | null;
  /** Phiên được gói tháng phủ (gắn gói lúc check-in). */
  coveredByMembership: boolean;
  /** Hóa đơn của phiên (không tính hóa đơn đã hủy); phiên đang mở hoặc đã hủy thì không có. */
  invoice: { id: string; code: string; totalAmount: number; status: 'unpaid' | 'paid' | 'cancelled' } | null;
}

export interface CustomerInvoiceView {
  id: string;
  code: string;
  branch: BranchRef;
  /** seat = phiên ngồi, membership = gói tháng, order = đơn canteen (thu ở Quầy bán hàng). */
  kind: 'seat' | 'membership' | 'order';
  totalAmount: number;
  status: 'unpaid' | 'paid' | 'cancelled';
  paidAt: Date | null;
  createdAt: Date;
}

export interface PageView<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

const dateOnly = (value: Date) => value.toISOString().slice(0, 10);

function toSummary(row: SummaryRow): CustomerSummaryView {
  const membership = row.memberships_memberships_customer_id_organization_idTousers[0];
  const lastSession = row.seat_sessions_seat_sessions_customer_id_organization_idTousers[0];
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    memberCode: row.member_code,
    isGuest: row.is_guest,
    createdAt: row.created_at,
    lockedAt: row.deleted_at,
    activeMembership: membership ? { id: membership.id, endsOn: dateOnly(membership.ends_on) } : null,
    lastVisitAt: lastSession?.started_at ?? null,
  };
}

function toSession(row: SessionRow): CustomerSessionView {
  const invoice = row.invoices[0];
  return {
    id: row.id,
    branch: row.branches,
    seatingType: row.seating_type,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    closeType: row.close_type,
    closeReason: row.close_reason,
    voidReason: row.void_reason,
    coveredByMembership: row.membership_id !== null,
    invoice: invoice
      ? { id: invoice.id, code: invoice.code, totalAmount: Number(invoice.total_amount), status: invoice.status }
      : null,
  };
}

function toInvoice(row: InvoiceRow): CustomerInvoiceView {
  return {
    id: row.id,
    code: row.code,
    branch: row.branches,
    kind: row.seat_session_id ? 'seat' : row.membership_id ? 'membership' : 'order',
    totalAmount: Number(row.total_amount),
    status: row.status,
    paidAt: row.paid_at,
    createdAt: row.created_at,
  };
}

/**
 * A. Quản lý khách hàng: danh sách, chi tiết, lịch sử phiên ngồi và hóa đơn, sửa thông tin.
 *
 * Phạm vi dữ liệu do RLS quyết định:
 * - users và memberships: nhân viên thấy toàn tổ chức (gói dùng ở mọi chi nhánh);
 * - seat_sessions và invoices: chỉ chi nhánh người xem có vai trò (chủ chuỗi thấy tất cả).
 * Sửa: khách vãng lai thì mọi nhân viên (users_update_guest); tài khoản khách thì chỉ chủ chuỗi (users_update_owner).
 * Khóa, mở khóa, đặt lại mật khẩu dùng lại các endpoint /accounts/:id/... (chủ chuỗi).
 */
@Injectable()
export class CustomerDirectoryService {
  constructor(
    private readonly rls: RlsContextService,
    private readonly authorization: AuthorizationService,
  ) {}

  list(query: ListCustomersQuery): Promise<PageView<CustomerSummaryView>> {
    return this.rls.run(async (tx) => {
      const today = await this.today(tx);
      const filters: Prisma.usersWhereInput[] = [
        customerWhere,
        { deleted_at: query.status === 'locked' ? { not: null } : null },
      ];
      if (query.q) {
        filters.push({
          OR: [
            { full_name: { contains: query.q, mode: 'insensitive' } },
            { phone: { contains: query.q } },
            { email: { contains: query.q, mode: 'insensitive' } },
            { member_code: { contains: query.q, mode: 'insensitive' } },
          ],
        });
      }
      if (query.type) {
        filters.push({ is_guest: query.type === 'guest' });
      }
      if (query.membership) {
        const active = activeMembershipWhere(today);
        filters.push({
          memberships_memberships_customer_id_organization_idTousers:
            query.membership === 'active' ? { some: active } : { none: active },
        });
      }
      const where: Prisma.usersWhereInput = { AND: filters };
      const total = await tx.users.count({ where });
      const rows = await tx.users.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: summarySelect(today),
      });
      return { items: rows.map(toSummary), total, page: query.page, pageSize: query.pageSize };
    });
  }

  /** Chi tiết một khách, kể cả đã khóa. Không phải khách (vd. tài khoản chỉ là nhân viên) thì 404. */
  findOne(customerId: string): Promise<CustomerDetailView> {
    return this.rls.run((tx) => this.findDetail(tx, customerId));
  }

  sessions(customerId: string, query: CustomerHistoryQuery): Promise<PageView<CustomerSessionView>> {
    return this.rls.run(async (tx) => {
      await this.assertCustomer(tx, customerId);
      const where: Prisma.seat_sessionsWhereInput = {
        customer_id: customerId,
        ...(query.branchId ? { branch_id: query.branchId } : {}),
      };
      const total = await tx.seat_sessions.count({ where });
      const rows = await tx.seat_sessions.findMany({
        where,
        orderBy: [{ started_at: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: sessionSelect,
      });
      return { items: rows.map(toSession), total, page: query.page, pageSize: query.pageSize };
    });
  }

  invoices(customerId: string, query: CustomerInvoicesQuery): Promise<PageView<CustomerInvoiceView>> {
    return this.rls.run(async (tx) => {
      await this.assertCustomer(tx, customerId);
      const where: Prisma.invoicesWhereInput = {
        customer_id: customerId,
        ...(query.branchId ? { branch_id: query.branchId } : {}),
        ...(query.status ? { status: query.status } : {}),
      };
      const total = await tx.invoices.count({ where });
      const rows = await tx.invoices.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: invoiceSelect,
      });
      return { items: rows.map(toInvoice), total, page: query.page, pageSize: query.pageSize };
    });
  }

  /** Sửa họ tên, SĐT, email của khách đang hoạt động. Tài khoản khách: chỉ chủ chuỗi (403 cho vai trò khác). */
  async update(user: AuthUser, customerId: string, dto: UpdateCustomerDto): Promise<CustomerDetailView> {
    try {
      return await this.rls.run(async (tx) => {
        const current = await tx.users.findFirst({
          where: { AND: [customerWhere, { id: customerId, deleted_at: null }] },
          select: { id: true, is_guest: true, full_name: true, phone: true, email: true },
        });
        if (!current) {
          throw new NotFoundException('Không tìm thấy khách (hoặc tài khoản đã bị khóa).');
        }
        if (!current.is_guest) {
          await this.authorization.authorize(BranchRolePolicy, 'has', user, OWNER_ROLES);
        }
        const fullName = dto.fullName ?? current.full_name;
        const phone = dto.phone === undefined ? current.phone : dto.phone;
        const email = dto.email === undefined ? current.email : dto.email;
        if (current.is_guest && !phone && !fullName) {
          throw new BadRequestException('Khách vãng lai phải còn họ tên hoặc số điện thoại.');
        }
        if (!current.is_guest && !phone && !email) {
          throw new BadRequestException('Tài khoản phải còn số điện thoại hoặc email để đăng nhập.');
        }
        await this.assertContactFree(tx, customerId, dto.phone ?? undefined, dto.email ?? undefined);
        // RLS chặn thì không dòng nào đổi: báo 404 như không thấy.
        const { count } = await tx.users.updateMany({
          where: { id: customerId, deleted_at: null, is_guest: current.is_guest },
          data: { full_name: dto.fullName, phone: dto.phone, email: dto.email },
        });
        if (count === 0) {
          throw new NotFoundException('Không tìm thấy khách (hoặc tài khoản đã bị khóa).');
        }
        return this.findDetail(tx, customerId);
      });
    } catch (error) {
      // Quầy khác vừa dùng cùng SĐT/email giữa lúc kiểm tra và lúc ghi.
      if (isUniqueViolation(error)) {
        throw new ConflictException('Số điện thoại hoặc email đã được dùng cho người khác.');
      }
      throw error;
    }
  }

  private async findDetail(tx: Tx, customerId: string): Promise<CustomerDetailView> {
    const today = await this.today(tx);
    const row = await tx.users.findFirst({
      where: { AND: [customerWhere, { id: customerId }] },
      select: summarySelect(today),
    });
    if (!row) {
      throw new NotFoundException('Không tìm thấy khách.');
    }
    const [open] = await tx.$queryRaw<{ branch_id: string; started_at: Date }[]>`
      SELECT branch_id, started_at FROM app.customer_active_session(${customerId}::uuid)`;
    const branch = open
      ? await tx.branches.findFirst({ where: { id: open.branch_id }, select: branchSelect })
      : null;
    return {
      ...toSummary(row),
      activeSession: open && branch ? { branch, startedAt: open.started_at } : null,
    };
  }

  private async assertCustomer(tx: Tx, customerId: string): Promise<void> {
    const found = await tx.users.findFirst({
      where: { AND: [customerWhere, { id: customerId }] },
      select: { id: true },
    });
    if (!found) {
      throw new NotFoundException('Không tìm thấy khách.');
    }
  }

  /** Báo rõ SĐT/email đã thuộc người khác (unique index vẫn chặn khi hai yêu cầu chạy cùng lúc). */
  private async assertContactFree(tx: Tx, customerId: string, phone?: string, email?: string): Promise<void> {
    if (phone) {
      const taken = await tx.users.findFirst({
        where: { phone, deleted_at: null, id: { not: customerId } },
        select: { member_code: true, is_guest: true },
      });
      if (taken) {
        throw new ConflictException(
          `Số điện thoại này đã thuộc ${taken.is_guest ? 'khách vãng lai' : 'tài khoản'} khác (mã ${taken.member_code}).`,
        );
      }
    }
    if (email) {
      const taken = await tx.users.findFirst({
        where: { email: { equals: email, mode: 'insensitive' }, deleted_at: null, id: { not: customerId } },
        select: { id: true },
      });
      if (taken) {
        throw new ConflictException('Email này đã được dùng cho người khác.');
      }
    }
  }

  /** Hôm nay theo giờ Việt Nam, dạng cột date của Prisma (00:00 UTC). */
  private async today(tx: Tx): Promise<Date> {
    const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
    return new Date(`${localDate(now)}T00:00:00Z`);
  }
}
