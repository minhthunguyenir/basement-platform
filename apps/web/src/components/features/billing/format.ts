import type { PaymentMethod } from "@/types/billing";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = { cash: "Tiền mặt", bank_transfer: "Chuyển khoản" };

const timeFormat = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});
const dateTimeFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

/** ISO → "14:05" (giờ Việt Nam). */
export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}

/** ISO → "06/12/2026" (ngày theo giờ Việt Nam). */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

/** ISO → "06/12 14:05" (giờ Việt Nam). */
export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

/** Khoảng thời gian → "2 giờ 05 phút", "12 phút". */
export function formatDuration(fromIso: string, to: Date | string): string {
  const end = typeof to === "string" ? new Date(to) : to;
  const minutes = Math.max(0, Math.floor((end.getTime() - Date.parse(fromIso)) / 60_000));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `${hours} giờ ${String(rest).padStart(2, "0")} phút` : `${rest} phút`;
}
