import { reportQuerySchema } from './reports.schemas';
import {
  addDays,
  bucketStart,
  bucketStarts,
  isCalendarDate,
  isoDayOfWeek,
  localMidnight,
  MAX_REPORT_DAYS,
  rangeProblem,
  resolveRange,
} from './report-time';

describe('resolveRange: ngày giờ VN sang mốc UTC', () => {
  it('00:00 giờ VN = 17:00 UTC hôm trước; mốc cuối là 00:00 ngày sau ngày kết thúc', () => {
    const range = resolveRange('2026-12-01', '2026-12-31');
    expect(range.start.toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-12-31T17:00:00.000Z');
    expect(range.days).toBe(31);
  });

  it('một ngày: từ 00:00 đến 24:00 giờ VN', () => {
    const range = resolveRange('2026-11-02', '2026-11-02');
    expect(range.days).toBe(1);
    expect(range.end.getTime() - range.start.getTime()).toBe(24 * 3600 * 1000);
  });

  it('phiên 23:30–00:30 giờ VN: 23:30 thuộc ngày trước, 00:30 thuộc ngày sau', () => {
    const before = new Date('2026-11-02T16:30:00Z'); // 23:30 ngày 02/11 giờ VN
    const after = new Date('2026-11-02T17:30:00Z'); // 00:30 ngày 03/11 giờ VN
    const day2 = resolveRange('2026-11-02', '2026-11-02');
    const day3 = resolveRange('2026-11-03', '2026-11-03');
    expect(before >= day2.start && before < day2.end).toBe(true);
    expect(after >= day3.start && after < day3.end).toBe(true);
    expect(localMidnight('2026-11-03').toISOString()).toBe('2026-11-02T17:00:00.000Z');
  });

  it('qua năm mới', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(resolveRange('2026-12-31', '2026-12-31').end.toISOString()).toBe('2026-12-31T17:00:00.000Z');
  });

  it(`từ chối khoảng ngược và khoảng quá ${MAX_REPORT_DAYS} ngày`, () => {
    expect(rangeProblem('2026-12-02', '2026-12-01')).toMatch(/trước hoặc bằng/);
    expect(rangeProblem('2026-10-01', addDays('2026-10-01', MAX_REPORT_DAYS - 1))).toBeNull();
    expect(rangeProblem('2026-10-01', addDays('2026-10-01', MAX_REPORT_DAYS))).toMatch(/tối đa 92 ngày/);
    expect(() => resolveRange('2026-12-02', '2026-12-01')).toThrow(RangeError);
  });
});

describe('isCalendarDate', () => {
  it.each([
    ['2026-12-01', true],
    ['2028-02-29', true],
    ['2026-02-29', false],
    ['2026-13-01', false],
    ['2026-1-01', false],
    ['01/12/2026', false],
  ])('%s → %s', (value, expected) => {
    expect(isCalendarDate(value)).toBe(expected);
  });
});

describe('Ô thời gian (khớp date_trunc của PostgreSQL)', () => {
  it('thứ ISO: thứ Hai = 1, Chủ nhật = 7', () => {
    expect(isoDayOfWeek('2026-11-02')).toBe(1);
    expect(isoDayOfWeek('2026-11-08')).toBe(7);
  });

  it('tuần bắt đầu thứ Hai, tháng bắt đầu ngày 1', () => {
    expect(bucketStart('2026-11-08', 'week')).toBe('2026-11-02');
    expect(bucketStart('2026-11-02', 'week')).toBe('2026-11-02');
    expect(bucketStart('2026-11-19', 'month')).toBe('2026-11-01');
    expect(bucketStart('2026-11-19', 'day')).toBe('2026-11-19');
  });

  it('theo ngày: đủ mọi ngày, tính cả hai đầu', () => {
    expect(bucketStarts('2026-12-30', '2027-01-02', 'day')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('theo tuần: ô đầu bắt đầu thứ Hai trước ngày đầu', () => {
    expect(bucketStarts('2026-11-04', '2026-11-20', 'week')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
  });

  it('theo tháng: qua năm mới', () => {
    expect(bucketStarts('2026-11-15', '2027-01-10', 'month')).toEqual(['2026-11-01', '2026-12-01', '2027-01-01']);
  });
});

describe('reportQuerySchema', () => {
  it('mặc định chia theo ngày', () => {
    expect(reportQuerySchema.parse({ from: '2026-12-01', to: '2026-12-07' })).toEqual({
      from: '2026-12-01',
      to: '2026-12-07',
      granularity: 'day',
    });
  });

  it('báo lỗi tiếng Việt khi ngày sai hoặc quá dài; không nhận tham số lạ', () => {
    expect(reportQuerySchema.safeParse({ from: '2026-02-30', to: '2026-03-01' }).success).toBe(false);
    const tooLong = reportQuerySchema.safeParse({ from: '2026-01-01', to: '2026-12-31' });
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0].message).toMatch(/tối đa 92 ngày/);
    expect(reportQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-02', branchId: 'x' }).success).toBe(false);
    expect(reportQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-02', granularity: 'year' }).success).toBe(false);
  });
});
