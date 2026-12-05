import type { OpeningHours } from "@/types/branches";

const VND = new Intl.NumberFormat("vi-VN");

/** 100000 → "100.000 ₫" */
export function formatVnd(amount: number): string {
  return `${VND.format(amount)} ₫`;
}

/** { open: "07:00", close: "23:00" } → "07:00 - 23:00" */
export function formatOpeningHours(hours: OpeningHours | null): string {
  return hours ? `${hours.open} - ${hours.close}` : "Chưa đặt";
}
