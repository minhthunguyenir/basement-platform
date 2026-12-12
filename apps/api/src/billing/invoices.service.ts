import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import { Prisma } from '@prisma/client';
import { RlsContextService } from '../auth/rls-context.service';
import type { AuthUser } from '../auth/auth.types';
import { BranchRolePolicy } from '../authorization/branch-role.policy';
import { STAFF_ROLES } from '../authorization/roles';
import { isUniqueViolation } from '../common/prisma-errors';
import { transferReferenceOf } from './invoice-code';
import type { ConfirmPaymentDto, PaymentMethod } from './invoices.schemas';
import { summarizeUnpaidOrders, unpaidOrdersArgs, type UnpaidOrdersView } from './unpaid-orders';
import { allocateTransferReference, buildVietQr, type VietQrView } from './vietqr';

type Tx = Prisma.TransactionClient;

export const invoiceSelect = {
  id: true,
  code: true,
  branch_id: true,
  customer_id: true,
  seat_session_id: true,
  membership_id: true,
  order_id: true,
  seat_amount: true,
  order_amount: true,
  total_amount: true,
  status: true,
  paid_at: true,
  created_at: true,
  users_invoices_customer_id_organization_idTousers: {
    select: { id: true, full_name: true, phone: true, member_code: true, is_guest: true },
  },
  seat_sessions: {
    select: {
      seating_type: true,
      started_at: true,
      ended_at: true,
      seat_session_segments: {
        orderBy: { started_at: 'asc' },
        select: {
          started_at: true,
          ended_at: true,
          price_per_hour: true,
          amount: true,
          is_covered_by_membership: true,
          time_slots: { select: { name: true } },
        },
      },
      orders: unpaidOrdersArgs,
    },
  },
  payments: {
    orderBy: { created_at: 'asc' },
    select: {
      id: true,
      method: true,
      amount: true,
      status: true,
      transfer_reference: true,
      confirmed_at: true,
    },
  },
} satisfies Prisma.invoicesSelect;

type InvoiceRow = Prisma.invoicesGetPayload<{ select: typeof invoiceSelect }>;

/** Hóa đơn trả cho client. Tiền (bigint trong DB) đổi sang number vì JSON không có bigint. */
export interface InvoiceView {
  id: string;
  code: string;
  branchId: string;
  status: 'unpaid' | 'paid' | 'cancelled';
  seatSessionId: string | null;
  membershipId: string | null;
  orderId: string | null;
  seatAmount: number;
  orderAmount: number;
  totalAmount: number;
  /** Nội dung chuyển khoản khách cần ghi (mã hóa đơn bỏ dấu gạch). */
  transferReference: string;
  paidAt: Date | null;
  createdAt: Date;
  customer: { id: string; fullName: string | null; phone: string | null; memberCode: string; isGuest: boolean } | null;
  /** Chỉ có ở hóa đơn phiên ngồi. */
  seatSession: {
    seatingType: 'laptop' | 'no_laptop';
    startedAt: Date;
    endedAt: Date | null;
    segments: {
      timeSlotName: string;
      startedAt: Date;
      endedAt: Date;
      pricePerHour: number;
      amount: number;
      isCoveredByMembership: boolean;
    }[];
    /** Đơn canteen của phiên chưa thanh toán (thu ở Quầy bán hàng). */
    unpaidOrders: UnpaidOrdersView;
  } | null;
  payments: {
    id: string;
    method: 'cash' | 'bank_transfer';
    amount: number;
    status: 'pending' | 'confirmed' | 'cancelled';
    transferReference: string | null;
    confirmedAt: Date | null;
  }[];
}

function toView(row: InvoiceRow): InvoiceView {
  const customer = row.users_invoices_customer_id_organization_idTousers;
  const session = row.seat_sessions;
  return {
    id: row.id,
    code: row.code,
    branchId: row.branch_id,
    status: row.status,
    seatSessionId: row.seat_session_id,
    membershipId: row.membership_id,
    orderId: row.order_id,
    seatAmount: Number(row.seat_amount),
    orderAmount: Number(row.order_amount),
    totalAmount: Number(row.total_amount),
    transferReference: transferReferenceOf(row.code),
    paidAt: row.paid_at,
    createdAt: row.created_at,
    customer: customer
      ? {
          id: customer.id,
          fullName: customer.full_name,
          phone: customer.phone,
          memberCode: customer.member_code,
          isGuest: customer.is_guest,
        }
      : null,
    seatSession: session
      ? {
          seatingType: session.seating_type,
          startedAt: session.started_at,
          endedAt: session.ended_at,
          segments: session.seat_session_segments.map((s) => ({
            timeSlotName: s.time_slots.name,
            startedAt: s.started_at,
            endedAt: s.ended_at,
            pricePerHour: Number(s.price_per_hour),
            amount: Number(s.amount),
            isCoveredByMembership: s.is_covered_by_membership,
          })),
          unpaidOrders: summarizeUnpaidOrders(session.orders),
        }
      : null,
    payments: row.payments.map((p) => ({
      id: p.id,
      method: p.method,
      amount: Number(p.amount),
      status: p.status,
      transferReference: p.transfer_reference,
      confirmedAt: p.confirmed_at,
    })),
  };
}

/**
 * Hóa đơn và thu tiền (dùng chung cho phiên ngồi, gói tháng; đơn canteen của phân hệ D dùng lại sau).
 *
 * Thu tiền: nhân viên chọn tiền mặt hoặc chuyển khoản rồi bấm xác nhận, tạo một payment `confirmed`
 * đủ số tiền và chuyển hóa đơn sang `paid` trong cùng giao dịch. Chuyển khoản: quầy hiện mã VietQR
 * (payment `pending` giữ nội dung chuyển khoản = mã hóa đơn bỏ dấu gạch), nhân viên tự đối chiếu rồi xác nhận.
 *
 * Phân quyền: nhân viên/quản lý/chủ có vai trò ở chi nhánh của hóa đơn. RLS ẩn hóa đơn của chi nhánh
 * không được giao và của tổ chức khác (404).
 */
@Injectable()
export class InvoicesService {
  constructor(
    private readonly rls: RlsContextService,
    private readonly authorization: AuthorizationService,
  ) {}

  /** Đọc một hóa đơn trong giao dịch có sẵn (vd. ngay sau khi check-out tạo hóa đơn). */
  async findView(tx: Tx, invoiceId: string): Promise<InvoiceView> {
    const row = await tx.invoices.findFirst({ where: { id: invoiceId }, select: invoiceSelect });
    if (!row) {
      throw new NotFoundException('Không tìm thấy hóa đơn.');
    }
    return toView(row);
  }

  async get(user: AuthUser, invoiceId: string): Promise<InvoiceView> {
    return this.rls.run(async (tx) => {
      const view = await this.findView(tx, invoiceId);
      await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, view.branchId);
      return view;
    });
  }

  /** Hóa đơn chưa thu tiền ở chi nhánh, cũ nhất trước (khách về chưa trả, phiên đóng thủ công…). */
  async listUnpaid(branchId: string): Promise<InvoiceView[]> {
    const rows = await this.rls.run((tx) =>
      tx.invoices.findMany({
        // Hóa đơn canteen (order_id) thu ở Quầy bán hàng của phân hệ D.
        where: { branch_id: branchId, status: 'unpaid', order_id: null },
        orderBy: { created_at: 'asc' },
        select: invoiceSelect,
      }),
    );
    return rows.map(toView);
  }

  /**
   * Tạo (hoặc lấy lại) mã VietQR cho hóa đơn chưa thu: một payment chuyển khoản `pending` giữ nội dung chuyển
   * khoản; mở lại hóa đơn thì dùng lại payment đó nên mã QR không đổi. Nhân viên vẫn tự xác nhận khi nhận tiền.
   */
  async createVietQr(user: AuthUser, invoiceId: string): Promise<{ invoice: InvoiceView; vietqr: VietQrView }> {
    return this.rls.run(async (tx) => {
      const invoice = await this.loadPayable(tx, user, invoiceId);
      if (invoice.total_amount === 0n) {
        throw new ConflictException('Hóa đơn 0 ₫ không cần thu tiền.');
      }
      let pending = await tx.payments.findFirst({
        where: { invoice_id: invoice.id, method: 'bank_transfer', status: 'pending' },
        select: { transfer_reference: true },
      });
      if (!pending) {
        pending = await tx.payments.create({
          data: {
            organization_id: invoice.organization_id,
            branch_id: invoice.branch_id,
            invoice_id: invoice.id,
            method: 'bank_transfer',
            amount: invoice.total_amount,
            status: 'pending',
            transfer_reference: await allocateTransferReference(tx, invoice.code),
            created_by: user.id,
          },
          select: { transfer_reference: true },
        });
      }
      const vietqr = await buildVietQr(
        tx,
        invoice.organization_id,
        invoice.total_amount,
        pending.transfer_reference ?? transferReferenceOf(invoice.code),
      );
      return { invoice: await this.findView(tx, invoice.id), vietqr };
    });
  }

  /**
   * Nhân viên xác nhận đã nhận đủ tiền mặt hoặc chuyển khoản cho hóa đơn.
   * Chuyển khoản: xác nhận payment `pending` của mã VietQR nếu có (giữ đúng nội dung chuyển khoản), không thì
   * tạo mới. Tiền mặt: hủy payment chuyển khoản đang chờ (khách đổi ý) rồi ghi lần thu tiền mặt.
   */
  async confirmPayment(user: AuthUser, invoiceId: string, dto: ConfirmPaymentDto): Promise<InvoiceView> {
    return this.rls.run(async (tx) => {
      const invoice = await this.loadPayable(tx, user, invoiceId);
      const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
      // Điều kiện status = 'unpaid': hai quầy xác nhận cùng lúc thì chỉ một bên thành công.
      const { count } = await tx.invoices.updateMany({
        where: { id: invoice.id, status: 'unpaid' },
        data: { status: 'paid', paid_at: now },
      });
      if (count === 0) {
        throw new ConflictException('Hóa đơn đã được thanh toán.');
      }
      if (invoice.total_amount === 0n) {
        return this.findView(tx, invoice.id);
      }

      const pending = await tx.payments.findFirst({
        where: { invoice_id: invoice.id, method: 'bank_transfer', status: 'pending' },
        select: { id: true },
      });
      if (pending && dto.method === 'bank_transfer') {
        await tx.payments.update({
          where: { id: pending.id },
          data: { status: 'confirmed', confirmed_by: user.id, confirmed_at: now },
        });
      } else {
        if (pending) {
          await tx.payments.update({
            where: { id: pending.id },
            data: { status: 'cancelled', cancelled_by: user.id, cancel_reason: 'Khách trả tiền mặt.' },
          });
        }
        await this.recordConfirmedPayment(tx, invoice, dto.method, user.id, now);
      }
      return this.findView(tx, invoice.id);
    });
  }

  /**
   * Hóa đơn phiên ngồi / gói tháng còn chưa thu, kèm khóa theo hóa đơn đến hết giao dịch (hai quầy thao tác
   * cùng lúc thì bên sau thấy kết quả của bên trước). Hóa đơn canteen thu ở Quầy bán hàng (phân hệ D).
   */
  private async loadPayable(tx: Tx, user: AuthUser, invoiceId: string) {
    const invoice = await tx.invoices.findFirst({
      where: { id: invoiceId },
      select: {
        id: true,
        organization_id: true,
        branch_id: true,
        code: true,
        status: true,
        total_amount: true,
        order_id: true,
      },
    });
    if (!invoice) {
      throw new NotFoundException('Không tìm thấy hóa đơn.');
    }
    await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, invoice.branch_id);
    if (invoice.order_id) {
      throw new BadRequestException('Hóa đơn canteen thu ở Quầy bán hàng.');
    }
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`invoice:${invoice.id}`}, 0))`;
    const fresh = await tx.invoices.findFirstOrThrow({ where: { id: invoice.id }, select: { status: true } });
    if (fresh.status !== 'unpaid') {
      throw new ConflictException(fresh.status === 'paid' ? 'Hóa đơn đã được thanh toán.' : 'Hóa đơn đã bị hủy.');
    }
    return invoice;
  }

  /**
   * Ghi một lần thu đủ tiền đã được nhân viên xác nhận. Người gọi tự chuyển hóa đơn sang `paid` trong cùng
   * giao dịch. Hóa đơn 0đ không có payment (payments.amount > 0).
   */
  async recordConfirmedPayment(
    tx: Tx,
    invoice: { id: string; organization_id: string; branch_id: string; code: string; total_amount: bigint },
    method: PaymentMethod,
    userId: string,
    now: Date,
  ): Promise<void> {
    try {
      await tx.payments.create({
        data: {
          organization_id: invoice.organization_id,
          branch_id: invoice.branch_id,
          invoice_id: invoice.id,
          method,
          amount: invoice.total_amount,
          status: 'confirmed',
          transfer_reference: method === 'bank_transfer' ? await allocateTransferReference(tx, invoice.code) : null,
          created_by: userId,
          confirmed_by: userId,
          confirmed_at: now,
        },
      });
    } catch (error) {
      // uq_payments_one_confirmed / uq_payments_reference: đã có lần thu khác cho hóa đơn này.
      if (isUniqueViolation(error)) {
        throw new ConflictException('Hóa đơn đã được thanh toán.');
      }
      throw error;
    }
  }
}
