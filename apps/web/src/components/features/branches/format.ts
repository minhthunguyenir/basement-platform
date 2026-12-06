import type { OpeningHours } from "@/types/branches";

const VND = new Intl.NumberFormat("vi-VN");

/** 100000 → "100.000 ₫" */
export function formatVnd(amount: number): string {
  return `${VND.format(amount)} ₫`;
}

/** Mở cửa 24/24 lưu là 00:00–24:00 (giống seed và API). */
export const ALL_DAY_HOURS: OpeningHours = { open: "00:00", close: "24:00" };

export function isAllDay(hours: OpeningHours | null | undefined): boolean {
  return hours?.open === ALL_DAY_HOURS.open && hours?.close === ALL_DAY_HOURS.close;
}

/** { open: "07:00", close: "23:00" } → "07:00 - 23:00"; 00:00–24:00 → "24/24" */
export function formatOpeningHours(hours: OpeningHours | null): string {
  if (!hours) return "Chưa đặt";
  return isAllDay(hours) ? "24/24" : `${hours.open} - ${hours.close}`;
}
