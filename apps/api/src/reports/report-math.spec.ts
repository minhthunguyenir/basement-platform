import { fillRevenueSeries, summarizeOccupancy, type OccupancyCell } from './report-math';

describe('fillRevenueSeries', () => {
  it('điền 0 cho ô không có hóa đơn, giữ thứ tự ô và cộng tổng', () => {
    const series = fillRevenueSeries(
      ['2026-12-01', '2026-12-02', '2026-12-03'],
      [{ bucket: '2026-12-02', seat: 10_000, order: 25_000, membership: 500_000, invoiceCount: 3 }],
    );
    expect(series).toEqual([
      { bucket: '2026-12-01', seat: 0, order: 0, membership: 0, total: 0, invoiceCount: 0 },
      { bucket: '2026-12-02', seat: 10_000, order: 25_000, membership: 500_000, total: 535_000, invoiceCount: 3 },
      { bucket: '2026-12-03', seat: 0, order: 0, membership: 0, total: 0, invoiceCount: 0 },
    ]);
  });
});

describe('summarizeOccupancy', () => {
  const A = 'branch-a';
  const B = 'branch-b';

  /** Một ngày thứ Hai trọn vẹn: mỗi giờ 1 ô, chưa ai ngồi. */
  const emptyMonday = (branchId: string): OccupancyCell[] =>
    Array.from({ length: 24 }, (_, hour) => ({ branchId, dow: 1, hour, hours: 1, seconds: 0 }));

  it('công suất = giây ngồi / (sức chứa × số giờ × 3600)', () => {
    const cells = emptyMonday(A).map((c) => (c.hour === 9 ? { ...c, seconds: 5 * 3600 } : c));
    const summary = summarizeOccupancy(new Map([[A, 10]]), cells);
    expect(summary.heatmap.find((c) => c.dow === 1 && c.hour === 9)?.rate).toBe(0.5);
    expect(summary.byHour[9].rate).toBe(0.5);
    expect(summary.byHour[10].rate).toBe(0);
    expect(summary.usedSeatHours).toBe(5);
    expect(summary.availableSeatHours).toBe(240);
    expect(summary.averageRate).toBeCloseTo(5 / 240, 4);
    expect(summary.byBranch.get(A)).toBeCloseTo(5 / 240, 4);
  });

  it('nhiều chi nhánh: cộng giây và cộng sức chứa; từng chi nhánh tính theo sức chứa riêng', () => {
    const cells = [
      ...emptyMonday(A).map((c) => (c.hour === 20 ? { ...c, seconds: 10 * 3600 } : c)),
      ...emptyMonday(B).map((c) => (c.hour === 20 ? { ...c, seconds: 5 * 3600 } : c)),
    ];
    const summary = summarizeOccupancy(
      new Map([
        [A, 10],
        [B, 20],
      ]),
      cells,
    );
    expect(summary.byHour[20].rate).toBe(0.5); // 15 giờ-ghế / 30 chỗ
    expect(summary.byBranch.get(A)).toBeCloseTo(10 / 240, 4);
    expect(summary.byBranch.get(B)).toBeCloseTo(5 / 480, 4);
  });

  it('giờ trong ngày gộp mọi thứ trong tuần; ô chưa có giờ nào trôi qua là null', () => {
    const cells: OccupancyCell[] = [
      { branchId: A, dow: 1, hour: 8, hours: 2, seconds: 2 * 3600 },
      { branchId: A, dow: 2, hour: 8, hours: 2, seconds: 6 * 3600 },
    ];
    const summary = summarizeOccupancy(new Map([[A, 4]]), cells);
    expect(summary.byHour[8].rate).toBe(0.5); // 8 giờ-ghế / (4 chỗ × 4 giờ)
    expect(summary.heatmap.find((c) => c.dow === 1 && c.hour === 8)?.rate).toBe(0.25);
    expect(summary.heatmap.find((c) => c.dow === 3 && c.hour === 8)?.rate).toBeNull();
    expect(summary.heatmap).toHaveLength(7 * 24);
  });

  it('khoảng ở tương lai hoặc không có chi nhánh: tỉ lệ null, không chia cho 0', () => {
    expect(summarizeOccupancy(new Map([[A, 10]]), []).averageRate).toBeNull();
    expect(summarizeOccupancy(new Map(), emptyMonday(A)).averageRate).toBeNull();
  });
});
