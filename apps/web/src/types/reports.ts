// Khớp với DTO của apps/api/src/reports (reports.service.ts, report-math.ts).

export type ReportGranularity = "day" | "week" | "month";

export interface RevenuePoint {
  /** Ngày bắt đầu ô (YYYY-MM-DD, giờ VN): ngày, thứ Hai của tuần, hoặc ngày 1 của tháng. */
  bucket: string;
  seat: number;
  order: number;
  membership: number;
  total: number;
  invoiceCount: number;
}

export interface ReportOverview {
  /** null = toàn chuỗi. */
  branchId: string | null;
  range: { from: string; to: string; days: number; granularity: ReportGranularity };
  capacity: number;
  revenue: {
    total: number;
    invoiceCount: number;
    byType: { seat: number; order: number; membership: number };
    byMethod: { cash: number; bankTransfer: number };
    unpaid: { amount: number; count: number };
    series: RevenuePoint[];
  };
  occupancy: {
    sessionCount: number;
    /** 0–1; null khi chưa có giờ nào trôi qua. */
    averageRate: number | null;
    usedSeatHours: number;
    availableSeatHours: number;
    byHour: { hour: number; rate: number | null }[];
    /** dow: 1 = thứ Hai … 7 = Chủ nhật. */
    heatmap: { dow: number; hour: number; rate: number | null }[];
  };
  branches: {
    id: string;
    code: string;
    name: string;
    capacity: number;
    revenue: number;
    sessionCount: number;
    occupancyRate: number | null;
  }[];
}
