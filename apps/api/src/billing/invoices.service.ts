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

/** Các cột cần để thu tiền một hóa đơn. */
const payableSelect = {
  id: true,
  organization_id: true,
  branch_id: true,
  code: true,
  status: true,
  total_amount: true,
  seat_session_id: true,
  order_id: true,
} satisfies Prisma.invoicesSelect;
type PayableInvoice = Prisma.invoicesGetPayload<{ select: typeof payableSelect }>;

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
   * Tạo (hoặc lấy lại) mã VietQR để thu một lần ở check-out: số tiền = tiền ngồi chưa thu + các đơn canteen chưa
   * trả của phiên. Nội dung chuyển khoản lấy từ payment chuyển khoản `pending` của hóa đơn chính (hóa đơn phiên
   * ngồi nếu chưa thu, không thì đơn canteen cũ nhất); mở lại thì dùng lại payment đó nên mã QR không đổi.
   * Nhân viên vẫn tự xác nhận khi nhận tiền.
   */
  async createVietQr(user: AuthUser, invoiceId: string): Promise<{ invoice: InvoiceView; vietqr: VietQrView }> {
    return this.rls.run(async (tx) => {
      const bill = await this.loadBill(tx, user, invoiceId);
      const due = bill.dueInvoices;
      if (due.length === 0) {
        throw new ConflictException('Hóa đơn đã được thanh toán.');
      }
      const total = due.reduce((sum, inv) => sum + inv.total_amount, 0n);
      if (total === 0n) {
        throw new ConflictException('Hóa đơn 0 ₫ không cần thu tiền.');
      }
      const primary = due.find((inv) => inv.total_amount > 0n)!;
      let pending = await tx.payments.findFirst({
        where: { invoice_id: primary.id, method: 'bank_transfer', status: 'pending' },
        select: { transfer_reference: true },
      });
      if (!pending) {
        pending = await tx.payments.create({
          data: {
            organization_id: primary.organization_id,
            branch_id: primary.branch_id,
            invoice_id: primary.id,
            method: 'bank_transfer',
            amount: primary.total_amount,
            status: 'pending',
            transfer_reference: await allocateTransferReference(tx, primary.code),
            created_by: user.id,
          },
          select: { transfer_reference: true },
        });
      }
      const vietqr = await buildVietQr(
        tx,
        primary.organization_id,
        total,
        pending.transfer_reference ?? transferReferenceOf(primary.code),
      );
      return { invoice: await this.findView(tx, bill.seat.id), vietqr };
    });
  }

  /**
   * Nhân viên xác nhận đã nhận đủ tiền mặt hoặc chuyển khoản. Một lần bấm thu hóa đơn phiên ngồi (nếu chưa thu)
   * và các hóa đơn canteen chưa trả của phiên mà web gửi kèm (`orderInvoiceIds`), tất cả trong một giao dịch:
   * - Danh sách hoặc tổng tiền khác dữ liệu hiện tại (Quầy bán hàng vừa thu/thêm đơn): 409, không thu gì.
   * - Mỗi hóa đơn một payment (payment thuộc đúng một hóa đơn). Chuyển khoản: xác nhận payment `pending` nếu có
   *   (giữ nội dung chuyển khoản), không thì tạo mới. Tiền mặt: hủy payment chuyển khoản đang chờ rồi ghi tiền mặt.
   * - Hóa đơn canteen đã thu thì đơn chuyển `open → confirmed`, giống Quầy bán hàng (phân hệ D).
   * Không gửi `orderInvoiceIds` thì chỉ thu hóa đơn phiên ngồi như trước.
   */
  async confirmPayment(user: AuthUser, invoiceId: string, dto: ConfirmPaymentDto): Promise<InvoiceView> {
    return this.rls.run(async (tx) => {
      const bill = await this.loadBill(tx, user, invoiceId);
      const seatDue = bill.seat.status === 'unpaid';

      let orders: typeof bill.orderInvoices = [];
      if (dto.orderInvoiceIds !== undefined) {
        const current = bill.orderInvoices.map((inv) => inv.id).sort();
        const sent = [...dto.orderInvoiceIds].sort();
        if (current.length !== sent.length || current.some((id, i) => id !== sent[i])) {
          throw new ConflictException('Đơn canteen của khách vừa thay đổi. Tải lại hóa đơn rồi thử lại.');
        }
        orders = bill.orderInvoices;
      }
      const invoices = [...(seatDue ? [bill.seat] : []), ...orders];
      if (invoices.length === 0) {
        throw new ConflictException('Hóa đơn đã được thanh toán.');
      }
      const total = invoices.reduce((sum, inv) => sum + inv.total_amount, 0n);
      if (dto.expectedTotal !== undefined && BigInt(dto.expectedTotal) !== total) {
        throw new ConflictException('Số tiền cần thu vừa thay đổi. Tải lại hóa đơn rồi thử lại.');
      }

      const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
      for (const invoice of invoices) {
        await this.payInvoice(tx, invoice, dto.method, user.id, now);
        if (invoice.order_id) {
          await tx.orders.updateMany({ where: { id: invoice.order_id, status: 'open' }, data: { status: 'confirmed' } });
        }
      }
      return this.findView(tx, bill.seat.id);
    });
  }

  /** Chuyển một hóa đơn sang `paid` (có điều kiện, để hai nơi thu cùng lúc chỉ một bên được) và ghi payment. */
  private async payInvoice(tx: Tx, invoice: PayableInvoice, method: PaymentMethod, userId: string, now: Date): Promise<void> {
    const { count } = await tx.invoices.updateMany({
      where: { id: invoice.id, status: 'unpaid' },
      data: { status: 'paid', paid_at: now },
    });
    if (count === 0) {
      // Quầy bán hàng vừa thu đơn này: hủy cả giao dịch, không thu dở dang.
      throw new ConflictException(
        invoice.order_id
          ? 'Đơn canteen của khách vừa thay đổi. Tải lại hóa đơn rồi thử lại.'
          : 'Hóa đơn đã được thanh toán.',
      );
    }
    if (invoice.total_amount === 0n) {
      return;
    }
    const pending = await tx.payments.findFirst({
      where: { invoice_id: invoice.id, method: 'bank_transfer', status: 'pending' },
      select: { id: true },
    });
    if (pending && method === 'bank_transfer') {
      await tx.payments.update({
        where: { id: pending.id },
        data: { status: 'confirmed', confirmed_by: userId, confirmed_at: now },
      });
      return;
    }
    if (pending) {
      await tx.payments.update({
        where: { id: pending.id },
        data: { status: 'cancelled', cancelled_by: userId, cancel_reason: 'Khách trả tiền mặt.' },
      });
    }
    await this.recordConfirmedPayment(tx, invoice, method, userId, now);
  }

  /**
   * Hóa đơn phiên ngồi / gói tháng cùng các hóa đơn canteen chưa trả của phiên, kèm khóa theo hóa đơn đến hết
   * giao dịch (hai quầy thao tác cùng lúc thì bên sau thấy kết quả của bên trước). `dueInvoices`: những hóa đơn
   * còn phải thu. Hóa đơn canteen gọi trực tiếp thì thu ở Quầy bán hàng (400).
   */
  private async loadBill(tx: Tx, user: AuthUser, invoiceId: string) {
    const found = await tx.invoices.findFirst({ where: { id: invoiceId }, select: { id: true, branch_id: true, order_id: true } });
    if (!found) {
      throw new NotFoundException('Không tìm thấy hóa đơn.');
    }
    await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, found.branch_id);
    if (found.order_id) {
      throw new BadRequestException('Hóa đơn canteen thu ở Quầy bán hàng.');
    }
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`invoice:${found.id}`}, 0))`;

    const seat = await tx.invoices.findFirstOrThrow({ where: { id: found.id }, select: payableSelect });
    if (seat.status === 'cancelled') {
      throw new ConflictException('Hóa đơn đã bị hủy.');
    }
    const orderInvoices = seat.seat_session_id
      ? await tx.invoices.findMany({
          where: { status: 'unpaid', orders: { seat_session_id: seat.seat_session_id, status: 'open' } },
          orderBy: { created_at: 'asc' },
          select: payableSelect,
        })
      : [];
    const dueInvoices = [...(seat.status === 'unpaid' ? [seat] : []), ...orderInvoices];
    return { seat, orderInvoices, dueInvoices };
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
