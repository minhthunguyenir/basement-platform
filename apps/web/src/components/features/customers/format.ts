import type { CustomerInvoice, CustomerSession, InvoiceStatus } from "@/types/accounts";

/** Tên hiển thị: họ tên, hoặc mã thành viên khi khách vãng lai chưa có tên. */
export function customerName(customer: { fullName: string | null; memberCode: string }): string {
  return customer.fullName ?? customer.memberCode;
}

export const SESSION_STATUS_LABELS: Record<CustomerSession["status"], string> = {
  active: "Đang ngồi",
  closed: "Đã đóng",
  void: "Đã hủy",
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  unpaid: "Chưa thu",
  paid: "Đã thu",
  cancelled: "Đã hủy",
};

export const INVOICE_KIND_LABELS: Record<CustomerInvoice["kind"], string> = {
  seat: "Phiên ngồi",
  membership: "Gói tháng",
  order: "Canteen",
};
