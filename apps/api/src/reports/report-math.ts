/**
 * G. Ghép số liệu đã tổng hợp bằng SQL thành dạng trả cho client: điền 0 cho ô trống, cộng chéo chi nhánh và
 * tính tỉ lệ công suất. Đầu vào luôn là kết quả GROUP BY (tối đa vài trăm dòng), không phải dòng giao dịch thô.
 */

/** Doanh thu theo loại hóa đơn (VND). */
export interface RevenueByType {
  seat: number;
  order: number;
  membership: number;
}

/** Một ô doanh thu (ngày/tuần/tháng), `bucket` là ngày bắt đầu ô theo giờ VN. */
export interface RevenuePoint extends RevenueByType {
  bucket: string;
  total: number;
  /** Số hóa đơn đã thu có tiền (bỏ hóa đơn 0 ₫ do gói tháng phủ). */
  invoiceCount: number;
}

/** Điền đủ mọi ô trong khoảng (ô không có hóa đơn = 0), giữ đúng thứ tự `buckets`. */
export function fillRevenueSeries(buckets: readonly string[], rows: readonly Omit<RevenuePoint, 'total'>[]): RevenuePoint[] {
  const byBucket = new Map(rows.map((row) => [row.bucket, row]));
  return buckets.map((bucket) => {
    const row = byBucket.get(bucket);
    const seat = row?.seat ?? 0;
    const order = row?.order ?? 0;
    const membership = row?.membership ?? 0;
    return { bucket, seat, order, membership, total: seat + order + membership, invoiceCount: row?.invoiceCount ?? 0 };
  });
}

/**
 * Giờ-ghế đã dùng của một chi nhánh trong các ô giờ có cùng (thứ, giờ):
 * - `hours`: số ô 1 giờ đã trôi qua trong khoảng báo cáo có thứ `dow` và giờ `hour` (giờ VN);
 * - `seconds`: tổng số giây ngồi của các phiên trong các ô đó.
 */
export interface OccupancyCell {
  branchId: string;
  dow: number;
  hour: number;
  hours: number;
  seconds: number;
}

export interface HeatmapCell {
  dow: number;
  hour: number;
  /** 0–1; null khi chưa có giờ nào trôi qua (khoảng ở tương lai). */
  rate: number | null;
}

export interface OccupancySummary {
  /** Công suất trung bình cả khoảng (0–1), null nếu chưa có giờ nào trôi qua hoặc không có chi nhánh. */
  averageRate: number | null;
  usedSeatHours: number;
  availableSeatHours: number;
  /** 24 ô, giờ 0–23. */
  byHour: { hour: number; rate: number | null }[];
  /** 7 × 24 ô, thứ 1 (thứ Hai) – 7 (Chủ nhật). */
  heatmap: HeatmapCell[];
  /** Công suất từng chi nhánh, theo `capacities`. */
  byBranch: Map<string, number | null>;
}

const SECONDS_PER_HOUR = 3600;

function rate(seconds: number, hours: number, capacity: number): number | null {
  const available = hours * capacity * SECONDS_PER_HOUR;
  return available > 0 ? Math.round((seconds / available) * 10_000) / 10_000 : null;
}

/**
 * Công suất = giờ-ghế đã dùng / (sức chứa × số giờ). Chi nhánh mở 24/24 nên mọi giờ đều tính vào mẫu số.
 * Sức chứa là giá trị hiện tại (bảng branches không lưu lịch sử). Nhiều chi nhánh thì cộng sức chứa.
 *
 * `capacities`: các chi nhánh trong phạm vi báo cáo. `cells`: kết quả SQL theo (chi nhánh, thứ, giờ); số ô giờ
 * (`hours`) giống nhau giữa các chi nhánh vì cùng một khoảng thời gian.
 */
export function summarizeOccupancy(capacities: ReadonlyMap<string, number>, cells: readonly OccupancyCell[]): OccupancySummary {
  const totalCapacity = [...capacities.values()].reduce((sum, c) => sum + c, 0);
  const slotHours = new Map<string, number>();
  const slotSeconds = new Map<string, number>();
  const branchSeconds = new Map<string, number>();
  const key = (dow: number, hour: number) => `${dow}:${hour}`;

  for (const cell of cells) {
    if (!capacities.has(cell.branchId)) {
      continue;
    }
    const k = key(cell.dow, cell.hour);
    slotHours.set(k, Math.max(slotHours.get(k) ?? 0, cell.hours));
    slotSeconds.set(k, (slotSeconds.get(k) ?? 0) + cell.seconds);
    branchSeconds.set(cell.branchId, (branchSeconds.get(cell.branchId) ?? 0) + cell.seconds);
  }

  const heatmap: HeatmapCell[] = [];
  const hourTotals = Array.from({ length: 24 }, () => ({ hours: 0, seconds: 0 }));
  let totalHours = 0;
  let totalSeconds = 0;
  for (let dow = 1; dow <= 7; dow++) {
    for (let hour = 0; hour < 24; hour++) {
      const hours = slotHours.get(key(dow, hour)) ?? 0;
      const seconds = slotSeconds.get(key(dow, hour)) ?? 0;
      heatmap.push({ dow, hour, rate: rate(seconds, hours, totalCapacity) });
      hourTotals[hour].hours += hours;
      hourTotals[hour].seconds += seconds;
      totalHours += hours;
      totalSeconds += seconds;
    }
  }

  const byBranch = new Map<string, number | null>();
  for (const [branchId, capacity] of capacities) {
    byBranch.set(branchId, rate(branchSeconds.get(branchId) ?? 0, totalHours, capacity));
  }

  return {
    averageRate: rate(totalSeconds, totalHours, totalCapacity),
    usedSeatHours: Math.round((totalSeconds / SECONDS_PER_HOUR) * 10) / 10,
    availableSeatHours: totalHours * totalCapacity,
    byHour: hourTotals.map((t, hour) => ({ hour, rate: rate(t.seconds, t.hours, totalCapacity) })),
    heatmap,
    byBranch,
  };
}
