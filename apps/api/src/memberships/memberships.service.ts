import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { RlsContextService } from '../auth/rls-context.service';
import type { AuthUser } from '../auth/auth.types';
import { generateInvoiceCode } from '../billing/invoice-code';
import { InvoicesService, type InvoiceView } from '../billing/invoices.service';
import { localDate, membershipEndsOn } from '../pricing/pricing.engine';
import type { SellMembershipDto } from './memberships.schemas';

type Tx = Prisma.TransactionClient;

/** Gói trong danh mục (đang bán). */
export interface MembershipPlanView {
  id: string;
  name: string;
  durationDays: number;
  /** VND */
  price: number;
}

/** Gói khách đã mua. Ngày dạng YYYY-MM-DD, tính cả ngày cuối. */
export interface MembershipView {
  id: string;
  planName: string;
  startsOn: string;
  endsOn: string;
  status: 'pending' | 'active' | 'cancelled';
  /** Còn hiệu lực hôm nay (giờ Việt Nam): check-in hôm nay sẽ được gói phủ. */
  activeToday: boolean;
}

const membershipSelect = {
  id: true,
  starts_on: true,
  ends_on: true,
  status: true,
  membership_plans: { select: { name: true } },
} satisfies Prisma.membershipsSelect;

type MembershipRow = Prisma.membershipsGetPayload<{ select: typeof membershipSelect }>;

const dateOnly = (value: Date) => value.toISOString().slice(0, 10);
/** Cột `date` của Prisma nhận Date lúc 00:00 UTC. */
const toDbDate = (day: string) => new Date(`${day}T00:00:00Z`);

function toView(row: MembershipRow, today: string): MembershipView {
  const startsOn = dateOnly(row.starts_on);
  const endsOn = dateOnly(row.ends_on);
  return {
    id: row.id,
    planName: row.membership_plans.name,
    startsOn,
    endsOn,
    status: row.status,
    activeToday: row.status === 'active' && startsOn <= today && today <= endsOn,
  };
}

/** 2027-01-04 → 04/01/2027 */
function formatDay(day: string): string {
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * C. Gói tháng. Chỉ có một loại gói, dùng ở mọi chi nhánh, phủ mọi hình thức ngồi.
 *
 * Bán tại quầy một bước: nhân viên chọn gói và phương thức, bấm "Đã thu tiền", hệ thống tạo cùng lúc gói
 * `active` (bắt đầu hôm nay theo giờ Việt Nam), hóa đơn đã thu (membership_id) và payment đã xác nhận.
 * Khách vãng lai không mua được (cần tài khoản). Khách còn gói chưa hết hạn thì không bán thêm.
 * Mua khi đang ngồi: phiên đang mở vẫn tính tiền; gói phủ từ lần check-in sau.
 */
@Injectable()
export class MembershipsService {
  constructor(
    private readonly rls: RlsContextService,
    private readonly invoices: InvoicesService,
  ) {}

  async listPlans(): Promise<MembershipPlanView[]> {
    const plans = await this.rls.run((tx) =>
      tx.membership_plans.findMany({
        where: { deleted_at: null },
        orderBy: [{ price: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, duration_days: true, price: true },
      }),
    );
    return plans.map((p) => ({ id: p.id, name: p.name, durationDays: p.duration_days, price: Number(p.price) }));
  }

  /** Gói của một khách, mới nhất trước. Khách xem của mình; nhân viên xem của mọi khách (RLS). */
  listForCustomer(customerId: string): Promise<MembershipView[]> {
    return this.rls.run(async (tx) => {
      const today = localDate(await this.dbNow(tx));
      const rows = await tx.memberships.findMany({
        where: { customer_id: customerId },
        orderBy: [{ starts_on: 'desc' }, { created_at: 'desc' }],
        select: membershipSelect,
      });
      return rows.map((row) => toView(row, today));
    });
  }

  sell(user: AuthUser, branchId: string, dto: SellMembershipDto): Promise<{ membership: MembershipView; invoice: InvoiceView }> {
    return this.rls.run(async (tx) => {
      const branch = await tx.branches.findFirst({ where: { id: branchId, deleted_at: null }, select: { id: true } });
      if (!branch) {
        throw new NotFoundException('Không tìm thấy chi nhánh.');
      }
      // Khóa theo khách đến hết giao dịch: hai quầy bán cùng lúc cho một khách thì bên sau thấy gói vừa bán.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`membership:${dto.customerId}`}, 0))`;

      const customer = await tx.users.findFirst({
        where: { id: dto.customerId, deleted_at: null },
        select: { id: true, is_guest: true },
      });
      if (!customer) {
        throw new NotFoundException('Không tìm thấy khách.');
      }
      if (customer.is_guest) {
        throw new ConflictException('Khách vãng lai không mua được gói. Hãy tạo tài khoản khách trước.');
      }
      const plan = await tx.membership_plans.findFirst({
        where: { id: dto.planId, deleted_at: null },
        select: { id: true, seating_type: true, duration_days: true, price: true },
      });
      if (!plan) {
        throw new NotFoundException('Không tìm thấy gói hoặc gói đã ngừng bán.');
      }

      const now = await this.dbNow(tx);
      const today = localDate(now);
      const current = await tx.memberships.findFirst({
        where: { customer_id: customer.id, status: 'active', ends_on: { gte: toDbDate(today) } },
        orderBy: { ends_on: 'desc' },
        select: { ends_on: true },
      });
      if (current) {
        throw new ConflictException(`Khách đang có gói đến hết ngày ${formatDay(dateOnly(current.ends_on))}.`);
      }

      const membership = await tx.memberships.create({
        data: {
          organization_id: user.organizationId,
          customer_id: customer.id,
          plan_id: plan.id,
          // Cột bắt buộc; một gói phủ mọi hình thức ngồi nên bộ tính giá không xét giá trị này.
          seating_type: plan.seating_type,
          starts_on: toDbDate(today),
          ends_on: toDbDate(membershipEndsOn(today, plan.duration_days)),
          status: 'active',
        },
        select: membershipSelect,
      });

      const invoice = await tx.invoices.create({
        data: {
          organization_id: user.organizationId,
          branch_id: branchId,
          customer_id: customer.id,
          membership_id: membership.id,
          code: generateInvoiceCode(now),
          seat_amount: 0n,
          order_amount: 0n,
          total_amount: plan.price,
          status: 'paid',
          paid_at: now,
          created_by: user.id,
        },
        select: { id: true, organization_id: true, branch_id: true, code: true, total_amount: true },
      });
      // Gói 0đ: hóa đơn đã thu, không có payment (payments.amount > 0).
      if (invoice.total_amount > 0n) {
        await this.invoices.recordConfirmedPayment(tx, invoice, dto.method, user.id, now);
      }

      return { membership: toView(membership, today), invoice: await this.invoices.findView(tx, invoice.id) };
    });
  }

  private async dbNow(tx: Tx): Promise<Date> {
    const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
    return now;
  }
}
