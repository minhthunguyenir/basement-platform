import type { PriceTableSlot, SeatingType } from "@/types/pricing";

export const SEATING_LABELS: Record<SeatingType, string> = { laptop: "Có laptop", no_laptop: "Không laptop" };

/** 1 = thứ Hai … 7 = Chủ nhật (ISO, giống API). */
export const DAY_SHORT: Record<number, string> = { 1: "T2", 2: "T3", 3: "T4", 4: "T5", 5: "T6", 6: "T7", 7: "CN" };

/** [1..7] → "T2 – CN"; [1, 3, 5] → "T2, T4, T6"; [6, 7] → "T7 – CN". */
export function formatDays(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const consecutive = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  if (consecutive && sorted.length > 2) return `${DAY_SHORT[sorted[0]]} – ${DAY_SHORT[sorted.at(-1)!]}`;
  return sorted.map((d) => DAY_SHORT[d]).join(", ");
}

/** "2027-01-04" → "04/01/2027" */
export function formatDay(day: string): string {
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
}

/** Hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD (chỉ để hiển thị; API tự tính ngày theo giờ máy chủ). */
export function vnToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
}

/** "2026-12-06" + 29 ngày → "2027-01-04" */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Nhóm các khung giờ giống nhau (tên, giờ, đơn giá) qua nhiều ngày thành một dòng của bảng giá. */
export interface PriceRow {
  key: string;
  name: string;
  startTime: string;
  endTime: string;
  days: number[];
  timeSlotIds: string[];
  prices: Record<SeatingType, number | null>;
}

export function groupPriceRows(slots: PriceTableSlot[]): PriceRow[] {
  const rows = new Map<string, PriceRow>();
  for (const slot of slots) {
    const key = [slot.name, slot.startTime, slot.endTime, slot.prices.laptop, slot.prices.no_laptop].join("|");
    const row = rows.get(key);
    if (row) {
      row.days.push(slot.dayOfWeek);
      row.timeSlotIds.push(slot.timeSlotId);
    } else {
      rows.set(key, {
        key,
        name: slot.name,
        startTime: slot.startTime,
        endTime: slot.endTime,
        days: [slot.dayOfWeek],
        timeSlotIds: [slot.timeSlotId],
        prices: { ...slot.prices },
      });
    }
  }
  // Xếp theo ngày đầu tiên rồi giờ bắt đầu.
  return [...rows.values()].sort((a, b) => a.days[0] - b.days[0] || a.startTime.localeCompare(b.startTime));
}
