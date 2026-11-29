import { calculateLateFee, defaultInPlaceDueAt, endOfDayVn, overdueDays } from './book-loans.utils';

const DAY = 24 * 60 * 60 * 1000;
const due = new Date('2026-11-10T10:00:00+07:00');

describe('calculateLateFee', () => {
  const perDay = 5_000;
  const deposit = 50_000;

  it('đúng hạn hoặc trả trước hạn: 0đ', () => {
    expect(calculateLateFee(due, due, perDay, deposit)).toBe(0);
    expect(calculateLateFee(due, new Date(due.getTime() - 3 * DAY), perDay, deposit)).toBe(0);
  });

  it('trễ 1 ngày (kể cả chỉ vài phút): tính tròn 1 ngày', () => {
    expect(calculateLateFee(due, new Date(due.getTime() + 60_000), perDay, deposit)).toBe(5_000);
    expect(calculateLateFee(due, new Date(due.getTime() + DAY), perDay, deposit)).toBe(5_000);
  });

  it('trễ nhiều ngày: làm tròn lên theo ngày', () => {
    expect(calculateLateFee(due, new Date(due.getTime() + 3 * DAY), perDay, deposit)).toBe(15_000);
    expect(calculateLateFee(due, new Date(due.getTime() + 3 * DAY + 1), perDay, deposit)).toBe(20_000);
    expect(overdueDays(due, new Date(due.getTime() + 3 * DAY + 1))).toBe(4);
  });

  it('phí phạt không vượt quá tiền cọc (late_fee_amount <= deposit_amount)', () => {
    expect(calculateLateFee(due, new Date(due.getTime() + 30 * DAY), perDay, deposit)).toBe(deposit);
  });

  it('phiếu không có cọc (đọc tại chỗ) thì phí luôn 0', () => {
    expect(calculateLateFee(due, new Date(due.getTime() + 30 * DAY), perDay, 0)).toBe(0);
  });
});

describe('hạn trả đọc tại chỗ', () => {
  it('endOfDayVn trả 23:59:59 giờ Việt Nam của ngày hiện tại', () => {
    expect(endOfDayVn(new Date('2026-11-29T09:00:00+07:00')).toISOString()).toBe('2026-11-29T16:59:59.000Z');
    // 00:30 giờ VN = 17:30 UTC hôm trước, vẫn thuộc ngày 30 theo giờ VN
    expect(endOfDayVn(new Date('2026-11-29T17:30:00Z')).toISOString()).toBe('2026-11-30T16:59:59.000Z');
  });

  it('mặc định là hết ngày; còn dưới 1 giờ thì lấy now + 1 giờ để luôn sau loaned_at', () => {
    const morning = new Date('2026-11-29T09:00:00+07:00');
    expect(defaultInPlaceDueAt(morning)).toEqual(endOfDayVn(morning));
    const late = new Date('2026-11-29T23:30:00+07:00');
    expect(defaultInPlaceDueAt(late).getTime()).toBe(late.getTime() + 60 * 60 * 1000);
  });
});
