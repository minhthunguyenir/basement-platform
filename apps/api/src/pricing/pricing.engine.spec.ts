import {
  type PricedTimeSlot,
  PricingError,
  amountFor,
  isMembershipActiveAt,
  localDate,
  membershipEndsOn,
  priceSession,
  roundUp,
  timeToSecond,
} from './pricing.engine';

/** Giờ Việt Nam (+07:00), ví dụ vn('2026-12-07T10:00'). */
const vn = (local: string) => new Date(`${local}:00+07:00`);

/** Bảng giá đã chốt: giờ vắng 00:00–16:00, giờ đông 16:00–24:00, cả 7 ngày. */
function standardSlots(): PricedTimeSlot[] {
  return [1, 2, 3, 4, 5, 6, 7].flatMap((d) => [
    {
      timeSlotId: `off-${d}`,
      dayOfWeek: d,
      startSecond: timeToSecond('00:00'),
      endSecond: timeToSecond('16:00'),
      pricePerHour: { laptop: 7000n, no_laptop: 4000n },
    },
    {
      timeSlotId: `peak-${d}`,
      dayOfWeek: d,
      startSecond: timeToSecond('16:00'),
      endSecond: timeToSecond('24:00'),
      pricePerHour: { laptop: 9000n, no_laptop: 5000n },
    },
  ]);
}

function price(start: string, end: string, overrides: Partial<Parameters<typeof priceSession>[0]> = {}) {
  return priceSession({
    startedAt: vn(start),
    endedAt: vn(end),
    seatingType: 'laptop',
    timeSlots: standardSlots(),
    coveredByMembership: false,
    ...overrides,
  });
}

// 2026-12-05 là thứ Bảy, 2026-12-06 Chủ nhật, 2026-12-07 thứ Hai.
describe('priceSession', () => {
  it('một đoạn trong giờ vắng, tròn 1 giờ', () => {
    const result = price('2026-12-07T10:00', '2026-12-07T11:00');
    expect(result.segments).toEqual([
      {
        timeSlotId: 'off-1',
        startedAt: vn('2026-12-07T10:00'),
        endedAt: vn('2026-12-07T11:00'),
        pricePerHour: 7000n,
        amount: 7000n,
        isCoveredByMembership: false,
      },
    ]);
    expect(result.rawAmount).toBe(7000n);
    expect(result.seatAmount).toBe(7000n);
  });

  it('dùng đơn giá theo hình thức ngồi', () => {
    expect(price('2026-12-07T10:00', '2026-12-07T11:00', { seatingType: 'no_laptop' }).seatAmount).toBe(4000n);
    expect(price('2026-12-07T17:00', '2026-12-07T18:00', { seatingType: 'no_laptop' }).seatAmount).toBe(5000n);
    expect(price('2026-12-07T17:00', '2026-12-07T18:00').seatAmount).toBe(9000n);
  });

  it('tính theo thời gian thực tế rồi làm tròn lên 1.000đ', () => {
    // 20 phút × 7.000đ/giờ = 2.333,33 → đoạn 2.334đ → phiên 3.000đ
    const result = price('2026-12-07T10:00', '2026-12-07T10:20');
    expect(result.segments[0].amount).toBe(2334n);
    expect(result.rawAmount).toBe(2334n);
    expect(result.seatAmount).toBe(3000n);
  });

  it('chia hết 1.000 thì không làm tròn thêm', () => {
    // 30 phút × 4.000đ/giờ = 2.000đ
    expect(price('2026-12-07T10:00', '2026-12-07T10:30', { seatingType: 'no_laptop' }).seatAmount).toBe(2000n);
  });

  it('tính đến từng giây, không thu tối thiểu', () => {
    const start = vn('2026-12-07T17:00');
    const result = priceSession({
      startedAt: start,
      endedAt: new Date(start.getTime() + 1000),
      seatingType: 'laptop',
      timeSlots: standardSlots(),
      coveredByMembership: false,
    });
    // 1 giây × 9.000đ/giờ = 2,5đ → 3đ → 1.000đ
    expect(result.rawAmount).toBe(3n);
    expect(result.seatAmount).toBe(1000n);
  });

  it('tách đoạn tại ranh giới khung giờ', () => {
    const result = price('2026-12-07T15:00', '2026-12-07T17:00');
    expect(result.segments.map((s) => [s.timeSlotId, s.startedAt, s.endedAt, s.amount])).toEqual([
      ['off-1', vn('2026-12-07T15:00'), vn('2026-12-07T16:00'), 7000n],
      ['peak-1', vn('2026-12-07T16:00'), vn('2026-12-07T17:00'), 9000n],
    ]);
    expect(result.seatAmount).toBe(16000n);
  });

  it('cộng các đoạn trước khi làm tròn', () => {
    // 15:30–16:10: 30 phút giờ vắng (3.500đ) + 10 phút giờ đông (1.500đ) = 5.000đ, không phải 4.000 + 2.000
    const result = price('2026-12-07T15:30', '2026-12-07T16:10');
    expect(result.segments.map((s) => s.amount)).toEqual([3500n, 1500n]);
    expect(result.seatAmount).toBe(5000n);
  });

  it('kết thúc đúng ranh giới thì không sinh đoạn rỗng', () => {
    const result = price('2026-12-07T14:00', '2026-12-07T16:00');
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0].endedAt).toEqual(vn('2026-12-07T16:00'));
  });

  it('tách đoạn tại nửa đêm và đổi sang khung của ngày hôm sau', () => {
    // thứ Hai 23:00 → thứ Ba 01:00
    const result = price('2026-12-07T23:00', '2026-12-08T01:00', { seatingType: 'no_laptop' });
    expect(result.segments.map((s) => [s.timeSlotId, s.startedAt, s.endedAt, s.amount])).toEqual([
      ['peak-1', vn('2026-12-07T23:00'), vn('2026-12-08T00:00'), 5000n],
      ['off-2', vn('2026-12-08T00:00'), vn('2026-12-08T01:00'), 4000n],
    ]);
    expect(result.seatAmount).toBe(9000n);
  });

  it('bắt đầu đúng nửa đêm', () => {
    const result = price('2026-12-08T00:00', '2026-12-08T00:30');
    expect(result.segments.map((s) => s.timeSlotId)).toEqual(['off-2']);
  });

  it('phiên dài nhiều ngày', () => {
    // thứ Hai 10:00 → thứ Tư 10:00: 4 đoạn mỗi ngày đủ, cắt ở 16:00 và 24:00
    const result = price('2026-12-07T10:00', '2026-12-09T10:00');
    expect(result.segments.map((s) => s.timeSlotId)).toEqual(['off-1', 'peak-1', 'off-2', 'peak-2', 'off-3']);
    // 6h×7.000 + 8h×9.000 + 16h×7.000 + 8h×9.000 + 10h×7.000
    expect(result.seatAmount).toBe(42000n + 72000n + 112000n + 72000n + 70000n);
  });

  it('ngày trong tuần theo ISO: 1 = thứ Hai, 7 = Chủ nhật', () => {
    // Giá cuối tuần khác ngày thường để thấy đúng khung theo ngày.
    const slots = standardSlots().map((s) =>
      s.dayOfWeek >= 6 ? { ...s, pricePerHour: { laptop: 12000n, no_laptop: 8000n } } : s,
    );
    const result = priceSession({
      startedAt: vn('2026-12-06T23:00'), // Chủ nhật
      endedAt: vn('2026-12-07T01:00'), // thứ Hai
      seatingType: 'laptop',
      timeSlots: slots,
      coveredByMembership: false,
    });
    expect(result.segments.map((s) => [s.timeSlotId, s.amount])).toEqual([
      ['peak-7', 12000n],
      ['off-1', 7000n],
    ]);
    expect(price('2026-12-05T10:00', '2026-12-05T11:00', { timeSlots: slots }).segments[0].timeSlotId).toBe('off-6');
  });

  it('khung giờ khác nhau theo ngày', () => {
    // Chủ nhật chỉ có một khung cả ngày.
    const slots = [
      ...standardSlots().filter((s) => s.dayOfWeek !== 7),
      { timeSlotId: 'sun', dayOfWeek: 7, startSecond: 0, endSecond: 86400, pricePerHour: { laptop: 6000n } },
    ];
    const result = price('2026-12-06T15:00', '2026-12-06T18:00', { timeSlots: slots });
    expect(result.segments.map((s) => [s.timeSlotId, s.amount])).toEqual([['sun', 18000n]]);
  });

  it('có gói tháng: mọi đoạn vẫn tách và ghi đơn giá, tiền 0', () => {
    const result = price('2026-12-07T15:00', '2026-12-08T01:00', { coveredByMembership: true });
    expect(result.segments).toHaveLength(3);
    for (const segment of result.segments) {
      expect(segment.isCoveredByMembership).toBe(true);
      expect(segment.amount).toBe(0n);
    }
    expect(result.segments.map((s) => s.pricePerHour)).toEqual([7000n, 9000n, 7000n]);
    expect(result.rawAmount).toBe(0n);
    expect(result.seatAmount).toBe(0n);
  });

  it('không có gói: đoạn không được phủ', () => {
    expect(price('2026-12-07T10:00', '2026-12-07T11:00').segments[0].isCoveredByMembership).toBe(false);
  });

  it('phiên dài 0 giây: không có đoạn, tiền 0', () => {
    const result = price('2026-12-07T10:00', '2026-12-07T10:00');
    expect(result.segments).toEqual([]);
    expect(result.seatAmount).toBe(0n);
  });

  it('báo lỗi khi thời điểm không thuộc khung giờ nào', () => {
    const slots = standardSlots().filter((s) => s.timeSlotId !== 'off-2');
    expect(() => price('2026-12-07T23:00', '2026-12-08T01:00', { timeSlots: slots })).toThrow(
      new PricingError('Chưa cấu hình khung giờ cho thứ Ba lúc 00:00.'),
    );
  });

  it('báo lỗi khi khung giờ thiếu đơn giá cho hình thức ngồi', () => {
    const slots = standardSlots().map((s) => ({ ...s, pricePerHour: { no_laptop: 4000n } }));
    expect(() => price('2026-12-07T10:00', '2026-12-07T11:00', { timeSlots: slots })).toThrow(
      new PricingError('Khung giờ thứ Hai 00:00–16:00 chưa có đơn giá cho hình thức ngồi có laptop.'),
    );
  });

  it('báo lỗi khi giờ rời sớm hơn giờ vào', () => {
    expect(() => price('2026-12-07T11:00', '2026-12-07T10:00')).toThrow(PricingError);
  });

  it('báo lỗi khi thời gian không hợp lệ', () => {
    expect(() =>
      priceSession({
        startedAt: new Date('x'),
        endedAt: new Date(),
        seatingType: 'laptop',
        timeSlots: standardSlots(),
        coveredByMembership: false,
      }),
    ).toThrow(PricingError);
  });

  it('kết quả thỏa CHECK của DB: đoạn liền nhau, không chồng, tổng chia hết 1.000', () => {
    const result = price('2026-12-07T09:13', '2026-12-08T17:47');
    for (let i = 0; i < result.segments.length; i++) {
      const s = result.segments[i];
      expect(s.endedAt.getTime()).toBeGreaterThan(s.startedAt.getTime());
      if (i > 0) {
        expect(s.startedAt).toEqual(result.segments[i - 1].endedAt);
      }
    }
    expect(result.segments[0].startedAt).toEqual(vn('2026-12-07T09:13'));
    expect(result.segments.at(-1)!.endedAt).toEqual(vn('2026-12-08T17:47'));
    expect(result.seatAmount % 1000n).toBe(0n);
    expect(result.seatAmount).toBeGreaterThanOrEqual(result.rawAmount);
  });
});

describe('amountFor / roundUp', () => {
  it('làm tròn lên đến đồng', () => {
    expect(amountFor(9000n, 60 * 60 * 1000)).toBe(9000n);
    expect(amountFor(7000n, 1)).toBe(1n);
    expect(amountFor(7000n, 0)).toBe(0n);
  });

  it('làm tròn lên bội số', () => {
    expect(roundUp(0n, 1000n)).toBe(0n);
    expect(roundUp(1n, 1000n)).toBe(1000n);
    expect(roundUp(1000n, 1000n)).toBe(1000n);
    expect(roundUp(1001n, 1000n)).toBe(2000n);
  });
});

describe('localDate', () => {
  it('đổi sang ngày theo giờ Việt Nam', () => {
    expect(localDate(new Date('2026-12-07T16:59:59Z'))).toBe('2026-12-07');
    expect(localDate(new Date('2026-12-07T17:00:00Z'))).toBe('2026-12-08');
  });
});

describe('isMembershipActiveAt', () => {
  const membership = { status: 'active', startsOn: '2026-12-01', endsOn: '2026-12-30' };

  it('tính cả ngày đầu và ngày cuối theo giờ Việt Nam', () => {
    expect(isMembershipActiveAt(membership, vn('2026-12-01T00:00'))).toBe(true);
    expect(isMembershipActiveAt(membership, vn('2026-12-30T23:59'))).toBe(true);
    expect(isMembershipActiveAt(membership, vn('2026-11-30T23:59'))).toBe(false);
    expect(isMembershipActiveAt(membership, vn('2026-12-31T00:00'))).toBe(false);
  });

  it('nhận cột date của Prisma (Date lúc 00:00 UTC)', () => {
    const fromDb = { status: 'active', startsOn: new Date('2026-12-01'), endsOn: new Date('2026-12-30') };
    expect(isMembershipActiveAt(fromDb, vn('2026-12-30T23:00'))).toBe(true);
    expect(isMembershipActiveAt(fromDb, vn('2026-12-31T06:00'))).toBe(false);
  });

  it('gói không ở trạng thái active thì không phủ', () => {
    expect(isMembershipActiveAt({ ...membership, status: 'cancelled' }, vn('2026-12-10T10:00'))).toBe(false);
    expect(isMembershipActiveAt({ ...membership, status: 'pending' }, vn('2026-12-10T10:00'))).toBe(false);
  });
});

describe('membershipEndsOn', () => {
  it('tính cả ngày cuối: mua 01/12, gói 30 ngày hết hạn 30/12', () => {
    expect(membershipEndsOn('2026-12-01', 30)).toBe('2026-12-30');
    expect(membershipEndsOn('2026-12-15', 30)).toBe('2027-01-13');
    expect(membershipEndsOn('2026-12-15', 1)).toBe('2026-12-15');
  });

  it('từ chối số ngày hoặc ngày bắt đầu sai', () => {
    expect(() => membershipEndsOn('2026-12-01', 0)).toThrow(PricingError);
    expect(() => membershipEndsOn('2026-12-01', 1.5)).toThrow(PricingError);
    expect(() => membershipEndsOn('01/12/2026', 30)).toThrow(PricingError);
  });
});

describe('timeToSecond', () => {
  it('đọc HH:MM, HH:MM:SS và 24:00', () => {
    expect(timeToSecond('00:00')).toBe(0);
    expect(timeToSecond('07:30:15')).toBe(7 * 3600 + 30 * 60 + 15);
    expect(timeToSecond('24:00:00')).toBe(86400);
  });

  it.each(['7:00', '24:00:01', '25:00', '10:60', 'abc'])('từ chối %s', (value) => {
    expect(() => timeToSecond(value)).toThrow(PricingError);
  });
});
