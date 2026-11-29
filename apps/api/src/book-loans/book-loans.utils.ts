export const DAY_MS = 24 * 60 * 60 * 1000;
/** Chi nhánh hoạt động theo giờ Việt Nam (UTC+7, không có DST). */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Số ngày quá hạn (làm tròn lên) tính đến `at`; 0 nếu chưa quá hạn. */
export function overdueDays(dueAt: Date, at: Date): number {
  const diff = at.getTime() - dueAt.getTime();
  return diff > 0 ? Math.ceil(diff / DAY_MS) : 0;
}

/**
 * Phí trễ hạn = số ngày quá hạn × phí/ngày của chi nhánh, bị chặn trên bởi tiền cọc
 * (chk_book_loans_fee: late_fee_amount <= deposit_amount).
 */
export function calculateLateFee(dueAt: Date, at: Date, lateFeePerDay: number, depositAmount: number): number {
  return Math.min(overdueDays(dueAt, at) * lateFeePerDay, depositAmount);
}

/** 23:59:59 (giờ Việt Nam) của ngày chứa `now`. */
export function endOfDayVn(now: Date): Date {
  const shifted = new Date(now.getTime() + VN_OFFSET_MS);
  const endShifted = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(), 23, 59, 59);
  return new Date(endShifted - VN_OFFSET_MS);
}

/**
 * Hạn trả mặc định của phiếu đọc tại chỗ: hết ngày hôm nay. Nếu còn dưới 1 giờ nữa là hết ngày
 * thì lấy now + 1 giờ để luôn thỏa chk_book_loans_due (due_at > loaned_at).
 */
export function defaultInPlaceDueAt(now: Date): Date {
  const eod = endOfDayVn(now);
  const minimum = new Date(now.getTime() + 60 * 60 * 1000);
  return eod.getTime() >= minimum.getTime() ? eod : minimum;
}
