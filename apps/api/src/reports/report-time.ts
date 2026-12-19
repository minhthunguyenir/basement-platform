/**
 * G. Mốc thời gian cho báo cáo. Mọi ranh giới ngày/tuần/tháng tính theo giờ Việt Nam (+07, không giờ mùa hè),
 * không theo múi giờ của máy chủ. Các hàm ở đây thuần TS (không đụng DB) để kiểm thử đơn vị được.
 */

/** Múi giờ truyền vào SQL (`AT TIME ZONE`, `date_trunc(..., tz)`). Cùng quy ước với pricing.engine (+07). */
export const REPORT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** Độ lệch so với UTC, dùng để đổi ngày địa phương sang mốc UTC. */
const LOCAL_OFFSET = '+07:00';

/** Khoảng ngày tối đa của một báo cáo (một quý), để truy vấn nhẹ trên Render Free 512 MB. */
export const MAX_REPORT_DAYS = 92;

export const GRANULARITIES = ['day', 'week', 'month'] as const;
export type Granularity = (typeof GRANULARITIES)[number];

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Khoảng báo cáo: hai đầu là ngày địa phương (tính cả hai), kèm mốc UTC tương ứng để truy vấn. */
export interface ReportRange {
  from: string;
  to: string;
  /** Số ngày, tính cả ngày đầu và ngày cuối. */
  days: number;
  /** 00:00 giờ VN của ngày `from`. */
  start: Date;
  /** 00:00 giờ VN của ngày sau `to` (mốc mở: `< end`). */
  end: Date;
}

/** `YYYY-MM-DD` có thật trên lịch (loại 2026-02-30). */
export function isCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Cộng `days` ngày vào một ngày lịch `YYYY-MM-DD`. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Số ngày từ `from` đến `to`, tính cả hai đầu (âm hoặc 0 nếu `to` trước `from`). */
export function daysBetweenInclusive(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY) + 1;
}

/** 00:00 giờ VN của một ngày lịch, dưới dạng mốc UTC. */
export function localMidnight(date: string): Date {
  return new Date(`${date}T00:00:00${LOCAL_OFFSET}`);
}

/** Lý do khoảng ngày không hợp lệ (tiếng Việt), hoặc `null`. Dùng trong schema Zod. */
export function rangeProblem(from: string, to: string): string | null {
  const days = daysBetweenInclusive(from, to);
  if (days < 1) {
    return 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.';
  }
  if (days > MAX_REPORT_DAYS) {
    return `Khoảng ngày tối đa ${MAX_REPORT_DAYS} ngày.`;
  }
  return null;
}

/** Đổi khoảng ngày địa phương sang mốc UTC. Người gọi đã kiểm tra bằng `rangeProblem`. */
export function resolveRange(from: string, to: string): ReportRange {
  const problem = rangeProblem(from, to);
  if (problem) {
    throw new RangeError(problem);
  }
  return { from, to, days: daysBetweenInclusive(from, to), start: localMidnight(from), end: localMidnight(addDays(to, 1)) };
}

/** Thứ trong tuần theo ISO: 1 = thứ Hai … 7 = Chủ nhật. */
export function isoDayOfWeek(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}

/**
 * Ngày bắt đầu của ô chứa `date`, khớp `date_trunc(unit, ...)` của PostgreSQL:
 * tuần bắt đầu thứ Hai (ISO), tháng bắt đầu ngày 1.
 */
export function bucketStart(date: string, granularity: Granularity): string {
  switch (granularity) {
    case 'day':
      return date;
    case 'week':
      return addDays(date, 1 - isoDayOfWeek(date));
    case 'month':
      return `${date.slice(0, 7)}-01`;
  }
}

function nextBucket(start: string, granularity: Granularity): string {
  switch (granularity) {
    case 'day':
      return addDays(start, 1);
    case 'week':
      return addDays(start, 7);
    case 'month': {
      const [year, month] = start.split('-').map(Number);
      return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
    }
  }
}

/**
 * Mọi ô (theo ngày bắt đầu) phủ khoảng `from`–`to`, kể cả ô không có dữ liệu. Ô đầu/cuối có thể chỉ phủ một phần
 * (tuần bắt đầu trước `from`), nhưng dữ liệu vẫn chỉ lấy trong khoảng.
 */
export function bucketStarts(from: string, to: string, granularity: Granularity): string[] {
  const result: string[] = [];
  for (let start = bucketStart(from, granularity); start <= to; start = nextBucket(start, granularity)) {
    result.push(start);
  }
  return result;
}
