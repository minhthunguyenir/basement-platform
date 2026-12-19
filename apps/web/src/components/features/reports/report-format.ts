import type { ReportGranularity } from "@/types/reports";

/** Giống API (apps/api/src/reports/report-time.ts): ranh giới ngày theo giờ Việt Nam. */
export const REPORT_TIME_ZONE = "Asia/Ho_Chi_Minh";
export const MAX_REPORT_DAYS = 92;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Hôm nay theo giờ VN, dạng YYYY-MM-DD (không theo múi giờ của máy người xem). */
export function todayInVietnam(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: REPORT_TIME_ZONE }).format(now);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

export function daysBetweenInclusive(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY) + 1;
}

/** Lý do khoảng ngày không hợp lệ, hoặc null. Cùng quy tắc với API (400). */
export function rangeProblem(from: string, to: string): string | null {
  if (!from || !to) return "Chọn đủ ngày bắt đầu và ngày kết thúc.";
  const days = daysBetweenInclusive(from, to);
  if (days < 1) return "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.";
  if (days > MAX_REPORT_DAYS) return `Khoảng ngày tối đa ${MAX_REPORT_DAYS} ngày.`;
  return null;
}

export type RangePreset = "7d" | "30d" | "90d" | "thisMonth" | "lastMonth";

export const RANGE_PRESETS: { id: RangePreset; label: string }[] = [
  { id: "7d", label: "7 ngày" },
  { id: "30d", label: "30 ngày" },
  { id: "90d", label: "90 ngày" },
  { id: "thisMonth", label: "Tháng này" },
  { id: "lastMonth", label: "Tháng trước" },
];

/** Khoảng ngày của một mốc có sẵn, tính đến hôm nay (giờ VN). */
export function presetRange(preset: RangePreset, today: string): { from: string; to: string } {
  switch (preset) {
    case "7d":
      return { from: addDays(today, -6), to: today };
    case "30d":
      return { from: addDays(today, -29), to: today };
    case "90d":
      return { from: addDays(today, -89), to: today };
    case "thisMonth":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "lastMonth": {
      const lastDay = addDays(`${today.slice(0, 7)}-01`, -1);
      return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay };
    }
  }
}

const VND = new Intl.NumberFormat("vi-VN");
const DECIMAL = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/** 100000 → "100.000 ₫" */
export function formatVnd(amount: number): string {
  return `${VND.format(amount)} ₫`;
}

/** Số nguyên có dấu chấm ngăn cách: 1284 → "1.284". */
export function formatCount(value: number): string {
  return VND.format(value);
}

/** Nhãn trục tiền gọn: 0, 500k, 1,5tr. */
export function formatCompactVnd(amount: number): string {
  if (amount >= 1_000_000) return `${DECIMAL.format(amount / 1_000_000)}tr`;
  if (amount >= 1_000) return `${DECIMAL.format(amount / 1_000)}k`;
  return VND.format(amount);
}

/** Tỉ lệ 0–1 → "12,5%"; null → "—". */
export function formatRate(rate: number | null): string {
  return rate === null ? "—" : `${DECIMAL.format(rate * 100)}%`;
}

/** Phần trăm trên trục (giá trị đã nhân 100): 25 → "25%". */
export function formatPercentTick(value: number): string {
  return `${DECIMAL.format(value)}%`;
}

/** "2026-12-05" → "05/12" */
export function formatDayMonth(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** "2026-12-05" → "05/12/2026" */
export function formatFullDate(date: string): string {
  return `${formatDayMonth(date)}/${date.slice(0, 4)}`;
}

/** Nhãn trục ngắn của một ô doanh thu. */
export function bucketTick(bucket: string, granularity: ReportGranularity): string {
  return granularity === "month" ? `${bucket.slice(5, 7)}/${bucket.slice(0, 4)}` : formatDayMonth(bucket);
}

/** Tên đầy đủ của một ô doanh thu (tooltip, bảng, CSV). */
export function bucketTitle(bucket: string, granularity: ReportGranularity): string {
  switch (granularity) {
    case "day":
      return `${DAY_LABELS[isoDayOfWeek(bucket) - 1]} ${formatFullDate(bucket)}`;
    case "week":
      return `Tuần ${formatDayMonth(bucket)} – ${formatFullDate(addDays(bucket, 6))}`;
    case "month":
      return `Tháng ${bucket.slice(5, 7)}/${bucket.slice(0, 4)}`;
  }
}

export function isoDayOfWeek(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}

/** Thứ trong tuần, chỉ số 0 = thứ Hai. */
export const DAY_LABELS = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"] as const;
export const DAY_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

/** 9 → "09:00–10:00" */
export function hourRange(hour: number): string {
  const pad = (h: number) => `${String(h).padStart(2, "0")}:00`;
  return `${pad(hour)}–${pad(hour + 1)}`;
}

/** Tải một bảng thành file CSV (UTF-8 có BOM để Excel đọc đúng tiếng Việt). Số giữ nguyên, không định dạng. */
export function downloadCsv(filename: string, header: string[], rows: (string | number)[][]): void {
  const escape = (cell: string | number) => {
    const text = String(cell);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const body = [header, ...rows].map((row) => row.map(escape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([`﻿${body}`], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
