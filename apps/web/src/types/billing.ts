// Khớp với DTO của apps/api/src/billing (invoices.service.ts, invoices.schemas.ts).

export type PaymentMethod = "cash" | "bank_transfer";

/** Đơn canteen của phiên chưa thanh toán (thu ở Quầy bán hàng). */
export interface UnpaidOrders {
  count: number;
  /** VND */
  amount: number;
}

/** Mã VietQR để khách quét (ảnh do img.vietqr.io sinh theo URL). */
export interface VietQr {
  qrUrl: string;
  bankId: string;
  accountNo: string;
  accountName: string;
  /** VND */
  amount: number;
  /** Nội dung chuyển khoản khách phải giữ nguyên. */
  transferContent: string;
}

/** POST /invoices/:id/vietqr */
export interface InvoiceVietQr {
  invoice: Invoice;
  vietqr: VietQr;
}

export interface InvoiceSegment {
  timeSlotName: string;
  startedAt: string;
  endedAt: string;
  /** VND */
  pricePerHour: number;
  amount: number;
  isCoveredByMembership: boolean;
}

export interface InvoicePayment {
  id: string;
  method: PaymentMethod;
  amount: number;
  status: "pending" | "confirmed" | "cancelled";
  transferReference: string | null;
  confirmedAt: string | null;
}

/** Hóa đơn: đúng một trong phiên ngồi, gói tháng, đơn canteen. Tiền tính bằng VND. */
export interface Invoice {
  id: string;
  code: string;
  branchId: string;
  status: "unpaid" | "paid" | "cancelled";
  seatSessionId: string | null;
  membershipId: string | null;
  orderId: string | null;
  seatAmount: number;
  orderAmount: number;
  totalAmount: number;
  /** Nội dung chuyển khoản (mã hóa đơn bỏ dấu gạch). */
  transferReference: string;
  paidAt: string | null;
  createdAt: string;
  customer: { id: string; fullName: string | null; phone: string | null; memberCode: string; isGuest: boolean } | null;
  seatSession: {
    seatingType: "laptop" | "no_laptop";
    startedAt: string;
    endedAt: string | null;
    segments: InvoiceSegment[];
    unpaidOrders: UnpaidOrders;
  } | null;
  payments: InvoicePayment[];
}
