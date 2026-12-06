/**
 * C. Bộ tính giá phiên ngồi: hàm thuần, không đụng DB.
 *
 * Quy tắc đã chốt (Sprint 3):
 * - Giờ địa phương cố định UTC+07:00 (Asia/Ho_Chi_Minh, Việt Nam không có giờ mùa hè).
 * - Ngày trong tuần theo ISO: 1 = thứ Hai … 7 = Chủ nhật.
 * - Phiên được tách thành đoạn tại ranh giới khung giờ và tại nửa đêm (khung giờ không vắt qua nửa đêm).
 * - Tiền mỗi đoạn = đơn giá/giờ × thời lượng thực tế, làm tròn lên đến đồng.
 *   Tiền phiên = tổng các đoạn, làm tròn lên bội số 1.000đ (chk_invoices_seat_rounding).
 * - Không miễn phí phút đầu, không thu tối thiểu.
 * - Thời điểm không thuộc khung giờ nào, hoặc khung giờ thiếu đơn giá: báo lỗi để quản lý cấu hình lại.
 * - Gói tháng: còn hiệu lực lúc vào thì phủ cả phiên, mọi hình thức ngồi; đoạn được phủ có tiền 0.
 */

export type SeatingType = 'laptop' | 'no_laptop';

/** Độ lệch giờ địa phương so với UTC, tính bằng phút (+07:00). */
export const LOCAL_UTC_OFFSET_MINUTES = 7 * 60;

/** Bội số làm tròn tiền phiên ngồi (VND). */
export const SEAT_AMOUNT_ROUNDING = 1000n;

const MS_PER_SECOND = 1000;
const SECONDS_PER_DAY = 24 * 60 * 60;
const MS_PER_DAY = SECONDS_PER_DAY * MS_PER_SECOND;
const MS_PER_HOUR = 60 * 60 * MS_PER_SECOND;

/** Khung giờ của chi nhánh kèm đơn giá theo hình thức ngồi (time_slots + price_rules). */
export interface PricedTimeSlot {
  timeSlotId: string;
  /** 1 = thứ Hai … 7 = Chủ nhật. */
  dayOfWeek: number;
  /** Giây kể từ 00:00 giờ địa phương, gồm cả đầu (0 … 86399). */
  startSecond: number;
  /** Giây kể từ 00:00 giờ địa phương, không gồm cuối (1 … 86400; 86400 = 24:00). */
  endSecond: number;
  /** Đơn giá/giờ (VND). Thiếu hình thức ngồi nào thì phiên rơi vào khung đó báo lỗi. */
  pricePerHour: Partial<Record<SeatingType, bigint>>;
}

export interface PricingInput {
  startedAt: Date;
  endedAt: Date;
  seatingType: SeatingType;
  /** Mọi khung giờ còn hiệu lực của chi nhánh (đủ 7 ngày). */
  timeSlots: readonly PricedTimeSlot[];
  /** Phiên có gắn gói tháng còn hiệu lực lúc vào (seat_sessions.membership_id). */
  coveredByMembership: boolean;
  /** Mặc định LOCAL_UTC_OFFSET_MINUTES; chỉ đổi trong test. */
  utcOffsetMinutes?: number;
}

/** Một đoạn tính tiền, tương ứng một dòng seat_session_segments. */
export interface PricedSegment {
  timeSlotId: string;
  startedAt: Date;
  endedAt: Date;
  pricePerHour: bigint;
  amount: bigint;
  isCoveredByMembership: boolean;
}

export interface PricingResult {
  segments: PricedSegment[];
  /** Tổng tiền các đoạn, chưa làm tròn. */
  rawAmount: bigint;
  /** Tiền phiên ngồi đã làm tròn lên bội số 1.000đ (invoices.seat_amount). */
  seatAmount: bigint;
}

/** Lỗi cấu hình giá (thiếu khung giờ, thiếu đơn giá) hoặc dữ liệu vào sai. Thông báo tiếng Việt cho nhân viên. */
export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PricingError';
  }
}

/** Tính tiền một phiên ngồi. */
export function priceSession(input: PricingInput): PricingResult {
  const offsetMs = (input.utcOffsetMinutes ?? LOCAL_UTC_OFFSET_MINUTES) * 60 * MS_PER_SECOND;
  const startMs = input.startedAt.getTime();
  const endMs = input.endedAt.getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw new PricingError('Thời gian phiên không hợp lệ.');
  }
  if (endMs < startMs) {
    throw new PricingError('Giờ rời sớm hơn giờ vào.');
  }

  const segments: PricedSegment[] = [];
  let cursor = startMs;
  while (cursor < endMs) {
    // Mọi phép tính ngày/giờ làm trên "giờ địa phương giả UTC": cộng độ lệch rồi dùng getUTC*.
    const local = cursor + offsetMs;
    const localDayStart = Math.floor(local / MS_PER_DAY) * MS_PER_DAY;
    const secondOfDay = Math.floor((local - localDayStart) / MS_PER_SECOND);
    const dayOfWeek = isoDayOfWeek(new Date(localDayStart));

    const slot = input.timeSlots.find(
      (s) => s.dayOfWeek === dayOfWeek && s.startSecond <= secondOfDay && secondOfDay < s.endSecond,
    );
    if (!slot) {
      throw new PricingError(
        `Chưa cấu hình khung giờ cho ${DAY_NAMES[dayOfWeek]} lúc ${formatSecondOfDay(secondOfDay)}.`,
      );
    }
    const pricePerHour = slot.pricePerHour[input.seatingType];
    if (pricePerHour === undefined) {
      throw new PricingError(
        `Khung giờ ${DAY_NAMES[dayOfWeek]} ${formatSecondOfDay(slot.startSecond)}–${formatSecondOfDay(slot.endSecond)} ` +
          `chưa có đơn giá cho hình thức ngồi ${SEATING_LABELS[input.seatingType]}.`,
      );
    }
    if (pricePerHour < 0n) {
      throw new PricingError('Đơn giá không được âm.');
    }

    const slotEndMs = localDayStart + slot.endSecond * MS_PER_SECOND - offsetMs;
    const segmentEnd = Math.min(endMs, slotEndMs);
    const covered = input.coveredByMembership;
    segments.push({
      timeSlotId: slot.timeSlotId,
      startedAt: new Date(cursor),
      endedAt: new Date(segmentEnd),
      pricePerHour,
      amount: covered ? 0n : amountFor(pricePerHour, segmentEnd - cursor),
      isCoveredByMembership: covered,
    });
    cursor = segmentEnd;
  }

  const rawAmount = segments.reduce((sum, s) => sum + s.amount, 0n);
  return { segments, rawAmount, seatAmount: roundUp(rawAmount, SEAT_AMOUNT_ROUNDING) };
}

/** Đơn giá/giờ × thời lượng (ms), làm tròn lên đến đồng. */
export function amountFor(pricePerHour: bigint, durationMs: number): bigint {
  return ceilDiv(pricePerHour * BigInt(durationMs), BigInt(MS_PER_HOUR));
}

/** Làm tròn lên bội số `step`. */
export function roundUp(value: bigint, step: bigint): bigint {
  return ceilDiv(value, step) * step;
}

/** Ngày theo giờ địa phương, dạng YYYY-MM-DD. */
export function localDate(at: Date, utcOffsetMinutes = LOCAL_UTC_OFFSET_MINUTES): string {
  return new Date(at.getTime() + utcOffsetMinutes * 60 * MS_PER_SECOND).toISOString().slice(0, 10);
}

/** Gói tháng còn hiệu lực tại thời điểm `at` (giờ địa phương). Hai đầu ngày đều tính. */
export function isMembershipActiveAt(
  membership: { status: string; startsOn: Date | string; endsOn: Date | string },
  at: Date,
  utcOffsetMinutes = LOCAL_UTC_OFFSET_MINUTES,
): boolean {
  if (membership.status !== 'active') {
    return false;
  }
  const day = localDate(at, utcOffsetMinutes);
  return dateOnly(membership.startsOn) <= day && day <= dateOnly(membership.endsOn);
}

/** Ngày hết hạn của gói mua từ `startsOn` (YYYY-MM-DD), tính cả ngày cuối: starts_on + duration − 1. */
export function membershipEndsOn(startsOn: string, durationDays: number): string {
  if (!Number.isInteger(durationDays) || durationDays <= 0) {
    throw new PricingError('Số ngày của gói phải là số nguyên dương.');
  }
  const start = Date.parse(`${startsOn}T00:00:00Z`);
  if (Number.isNaN(start)) {
    throw new PricingError('Ngày bắt đầu gói không hợp lệ.');
  }
  return new Date(start + (durationDays - 1) * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Cột `time` (HH:MM hoặc HH:MM:SS, cho phép 24:00) thành số giây kể từ 00:00. */
export function timeToSecond(value: string): number {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) {
    throw new PricingError(`Giờ không hợp lệ: ${value}.`);
  }
  const [h, m, s] = [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
  const total = h * 3600 + m * 60 + s;
  if (m > 59 || s > 59 || total > SECONDS_PER_DAY) {
    throw new PricingError(`Giờ không hợp lệ: ${value}.`);
  }
  return total;
}

export const DAY_NAMES: Record<number, string> = {
  1: 'thứ Hai',
  2: 'thứ Ba',
  3: 'thứ Tư',
  4: 'thứ Năm',
  5: 'thứ Sáu',
  6: 'thứ Bảy',
  7: 'Chủ nhật',
};

const SEATING_LABELS: Record<SeatingType, string> = { laptop: 'có laptop', no_laptop: 'không laptop' };

function isoDayOfWeek(localMidnight: Date): number {
  const day = localMidnight.getUTCDay(); // 0 = Chủ nhật
  return day === 0 ? 7 : day;
}

/** Số giây kể từ 00:00 thành HH:MM (86400 → 24:00). */
export function formatSecondOfDay(second: number): string {
  const h = Math.floor(second / 3600);
  const m = Math.floor((second % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function dateOnly(value: Date | string): string {
  return typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}

function ceilDiv(a: bigint, b: bigint): bigint {
  return a <= 0n ? 0n : (a + b - 1n) / b;
}
