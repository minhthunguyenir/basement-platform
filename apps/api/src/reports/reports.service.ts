import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RlsContextService } from '../auth/rls-context.service';
import type { AuthUser } from '../auth/auth.types';
import { hasChainWideRole, MANAGER_ROLES } from '../authorization/roles';
import { fillRevenueSeries, summarizeOccupancy, type HeatmapCell, type RevenueByType, type RevenuePoint } from './report-math';
import { bucketStarts, REPORT_TIME_ZONE, resolveRange, type Granularity } from './report-time';
import type { ReportQuery } from './reports.schemas';

type Tx = Prisma.TransactionClient;

/** Hai mốc UTC dạng ISO (có `Z`), ép `::timestamptz` trong SQL nên không phụ thuộc TimeZone của phiên kết nối. */
interface SqlRange {
  start: string;
  end: string;
}

/** Báo cáo tổng hợp trả cho trang /reports. Tiền là VND (number), tỉ lệ công suất 0–1. */
export interface ReportOverview {
  /** null = toàn chuỗi. */
  branchId: string | null;
  range: { from: string; to: string; days: number; granularity: Granularity };
  /** Tổng sức chứa hiện tại của các chi nhánh trong phạm vi. */
  capacity: number;
  revenue: {
    total: number;
    invoiceCount: number;
    byType: RevenueByType;
    byMethod: { cash: number; bankTransfer: number };
    /** Hóa đơn chưa thu phát sinh trong khoảng (theo ngày lập). Không tính vào doanh thu. */
    unpaid: { amount: number; count: number };
    series: RevenuePoint[];
  };
  occupancy: {
    /** Số phiên ngồi bắt đầu trong khoảng (bỏ phiên hủy). */
    sessionCount: number;
    averageRate: number | null;
    usedSeatHours: number;
    availableSeatHours: number;
    byHour: { hour: number; rate: number | null }[];
    heatmap: HeatmapCell[];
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

interface BranchRow {
  id: string;
  code: string;
  name: string;
  capacity: number;
}

/**
 * G. Báo cáo doanh thu và công suất. Không có bảng riêng: mọi số liệu tổng hợp bằng SQL (GROUP BY) từ invoices,
 * payments, seat_sessions và branches, trong ngữ cảnh RLS của người xem; chỉ kết quả đã gom (vài trăm dòng)
 * về tới Node.
 *
 * Định nghĩa:
 * - Doanh thu: hóa đơn `paid`, ghi nhận theo ngày `paid_at` (giờ VN). Loại hóa đơn theo cột đích (phiên ngồi /
 *   đơn canteen / gói tháng); gói tháng ghi một lần vào ngày bán, tại chi nhánh bán. Phương thức lấy từ lần thu
 *   `confirmed` (mỗi hóa đơn có tối đa một lần). Hóa đơn hủy và chưa thu không tính. Phí trễ hạn sách không đi qua
 *   hóa đơn nên không có ở đây.
 * - Công suất: phiên ngồi `active` (tính đến hiện tại) và `closed`, bỏ `void`; chia theo ô 1 giờ giờ VN, chỉ lấy
 *   các ô đã trôi qua trọn vẹn. Xem summarizeOccupancy() cho công thức.
 * - Chi nhánh đã xóa mềm không nằm trong báo cáo.
 *
 * Phân quyền: chủ chuỗi và quản lý. Báo cáo một chi nhánh: guard @RequireRole kiểm tra chi nhánh. Toàn chuỗi:
 * chỉ vai trò quản lý toàn chuỗi (kiểm tra ở đây). RLS vẫn giới hạn dòng đọc được.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly rls: RlsContextService) {}

  async overview(user: AuthUser, branchId: string | null, query: ReportQuery): Promise<ReportOverview> {
    if (branchId === null && !hasChainWideRole(user.roles ?? [], MANAGER_ROLES)) {
      throw new ForbiddenException('Chỉ chủ chuỗi hoặc quản lý toàn chuỗi mới xem được báo cáo toàn chuỗi.');
    }
    const range = resolveRange(query.from, query.to);

    return this.rls.run(async (tx) => {
      const branches = await tx.$queryRaw<BranchRow[]>`
        SELECT b.id, b.code, b.name, b.capacity
        FROM branches b
        WHERE b.deleted_at IS NULL AND (${branchId}::uuid IS NULL OR b.id = ${branchId}::uuid)
        ORDER BY b.code`;
      if (branchId !== null && branches.length === 0) {
        throw new NotFoundException('Không tìm thấy chi nhánh.');
      }

      const scope = Prisma.sql`b.deleted_at IS NULL AND (${branchId}::uuid IS NULL OR b.id = ${branchId}::uuid)`;
      const sqlRange: SqlRange = { start: range.start.toISOString(), end: range.end.toISOString() };
      const revenue = await this.revenue(tx, scope, sqlRange, query.granularity);
      const branchRevenue = await this.branchRevenue(tx, scope, sqlRange);
      const sessions = await this.sessionCounts(tx, scope, sqlRange);
      const cells = await this.occupancyCells(tx, scope, sqlRange);

      const capacities = new Map(branches.map((b) => [b.id, b.capacity]));
      const occupancy = summarizeOccupancy(capacities, cells);
      const series = fillRevenueSeries(bucketStarts(range.from, range.to, query.granularity), revenue.series);
      const byType = series.reduce<RevenueByType>(
        (sum, p) => ({ seat: sum.seat + p.seat, order: sum.order + p.order, membership: sum.membership + p.membership }),
        { seat: 0, order: 0, membership: 0 },
      );

      return {
        branchId,
        range: { from: range.from, to: range.to, days: range.days, granularity: query.granularity },
        capacity: [...capacities.values()].reduce((sum, c) => sum + c, 0),
        revenue: {
          total: byType.seat + byType.order + byType.membership,
          invoiceCount: series.reduce((sum, p) => sum + p.invoiceCount, 0),
          byType,
          byMethod: revenue.byMethod,
          unpaid: revenue.unpaid,
          series,
        },
        occupancy: {
          sessionCount: [...sessions.values()].reduce((sum, n) => sum + n, 0),
          averageRate: occupancy.averageRate,
          usedSeatHours: occupancy.usedSeatHours,
          availableSeatHours: occupancy.availableSeatHours,
          byHour: occupancy.byHour,
          heatmap: occupancy.heatmap,
        },
        branches: branches.map((b) => ({
          id: b.id,
          code: b.code,
          name: b.name,
          capacity: b.capacity,
          revenue: branchRevenue.get(b.id) ?? 0,
          sessionCount: sessions.get(b.id) ?? 0,
          occupancyRate: occupancy.byBranch.get(b.id) ?? null,
        })),
      };
    });
  }

  /** Doanh thu theo ô thời gian và loại, theo phương thức, và hóa đơn chưa thu. */
  private async revenue(tx: Tx, scope: Prisma.Sql, range: SqlRange, granularity: Granularity) {
    const seriesRows = await tx.$queryRaw<
      { bucket: string; seat: bigint; order: bigint; membership: bigint; invoice_count: number }[]
    >`
      SELECT to_char(date_trunc(${granularity}, i.paid_at AT TIME ZONE ${REPORT_TIME_ZONE}), 'YYYY-MM-DD') AS bucket,
             coalesce(sum(i.total_amount) FILTER (WHERE i.seat_session_id IS NOT NULL), 0)::bigint AS seat,
             coalesce(sum(i.total_amount) FILTER (WHERE i.order_id IS NOT NULL), 0)::bigint AS "order",
             coalesce(sum(i.total_amount) FILTER (WHERE i.membership_id IS NOT NULL), 0)::bigint AS membership,
             count(*) FILTER (WHERE i.total_amount > 0)::int AS invoice_count
      FROM invoices i
      JOIN branches b ON b.id = i.branch_id
      WHERE ${scope} AND i.status = 'paid' AND i.paid_at >= ${range.start}::timestamptz AND i.paid_at < ${range.end}::timestamptz
      GROUP BY 1`;

    const methodRows = await tx.$queryRaw<{ method: 'cash' | 'bank_transfer'; amount: bigint }[]>`
      SELECT p.method::text AS method, coalesce(sum(p.amount), 0)::bigint AS amount
      FROM invoices i
      JOIN branches b ON b.id = i.branch_id
      JOIN payments p ON p.invoice_id = i.id AND p.status = 'confirmed'
      WHERE ${scope} AND i.status = 'paid' AND i.paid_at >= ${range.start}::timestamptz AND i.paid_at < ${range.end}::timestamptz
      GROUP BY p.method`;

    const [unpaid] = await tx.$queryRaw<{ amount: bigint; count: number }[]>`
      SELECT coalesce(sum(i.total_amount), 0)::bigint AS amount, count(*)::int AS count
      FROM invoices i
      JOIN branches b ON b.id = i.branch_id
      WHERE ${scope} AND i.status = 'unpaid' AND i.created_at >= ${range.start}::timestamptz AND i.created_at < ${range.end}::timestamptz`;

    const method = (name: 'cash' | 'bank_transfer') => Number(methodRows.find((r) => r.method === name)?.amount ?? 0n);
    return {
      series: seriesRows.map((r) => ({
        bucket: r.bucket,
        seat: Number(r.seat),
        order: Number(r.order),
        membership: Number(r.membership),
        invoiceCount: r.invoice_count,
      })),
      byMethod: { cash: method('cash'), bankTransfer: method('bank_transfer') },
      unpaid: { amount: Number(unpaid.amount), count: unpaid.count },
    };
  }

  /** Doanh thu đã thu theo chi nhánh. */
  private async branchRevenue(tx: Tx, scope: Prisma.Sql, range: SqlRange): Promise<Map<string, number>> {
    const rows = await tx.$queryRaw<{ branch_id: string; amount: bigint }[]>`
      SELECT i.branch_id, sum(i.total_amount)::bigint AS amount
      FROM invoices i
      JOIN branches b ON b.id = i.branch_id
      WHERE ${scope} AND i.status = 'paid' AND i.paid_at >= ${range.start}::timestamptz AND i.paid_at < ${range.end}::timestamptz
      GROUP BY i.branch_id`;
    return new Map(rows.map((r) => [r.branch_id, Number(r.amount)]));
  }

  /** Số phiên ngồi bắt đầu trong khoảng, theo chi nhánh (bỏ phiên hủy). */
  private async sessionCounts(tx: Tx, scope: Prisma.Sql, range: SqlRange): Promise<Map<string, number>> {
    const rows = await tx.$queryRaw<{ branch_id: string; count: number }[]>`
      SELECT s.branch_id, count(*)::int AS count
      FROM seat_sessions s
      JOIN branches b ON b.id = s.branch_id
      WHERE ${scope} AND s.status <> 'void' AND s.started_at >= ${range.start}::timestamptz AND s.started_at < ${range.end}::timestamptz
      GROUP BY s.branch_id`;
    return new Map(rows.map((r) => [r.branch_id, r.count]));
  }

  /**
   * Giờ-ghế theo (chi nhánh, thứ, giờ) giờ VN.
   * - `hours`: các ô 1 giờ trong khoảng đã trôi qua trọn vẹn (ô giờ hiện tại chưa tính).
   * - `usage`: mỗi phiên tự sinh các ô giờ nó đi qua (LATERAL generate_series), nên chỉ duyệt đúng số giờ đã ngồi.
   *   Phiên 23:30–00:30 rơi vào ô 23:00 ngày trước và ô 00:00 ngày sau, mỗi ô 1.800 giây.
   * Giờ VN không có giờ mùa hè nên ô 1 giờ theo UTC trùng ô 1 giờ theo giờ VN.
   */
  private async occupancyCells(tx: Tx, scope: Prisma.Sql, range: SqlRange) {
    const rows = await tx.$queryRaw<
      { branch_id: string; dow: number; hour: number; hours: number; seconds: number }[]
    >`
      WITH scope AS (
        SELECT b.id FROM branches b WHERE ${scope}
      ),
      hours AS (
        SELECT slot AS hour_start
        FROM generate_series(${range.start}::timestamptz, ${range.end}::timestamptz - interval '1 hour', interval '1 hour') AS slot
        WHERE slot + interval '1 hour' <= now()
      ),
      sessions AS (
        SELECT s.branch_id, s.started_at, least(coalesce(s.ended_at, now()), ${range.end}::timestamptz) AS ended_at
        FROM seat_sessions s
        JOIN scope ON scope.id = s.branch_id
        WHERE s.status <> 'void' AND s.started_at < ${range.end}::timestamptz
          AND coalesce(s.ended_at, now()) > ${range.start}::timestamptz
      ),
      usage AS (
        SELECT s.branch_id, slot.hour_start,
               sum(extract(epoch FROM least(slot.hour_start + interval '1 hour', s.ended_at)
                                     - greatest(slot.hour_start, s.started_at))) AS seconds
        FROM sessions s
        CROSS JOIN LATERAL generate_series(
          date_trunc('hour', greatest(s.started_at, ${range.start}::timestamptz), ${REPORT_TIME_ZONE}),
          s.ended_at - interval '1 microsecond',
          interval '1 hour') AS slot(hour_start)
        GROUP BY s.branch_id, slot.hour_start
      )
      SELECT scope.id AS branch_id,
             extract(isodow FROM hours.hour_start AT TIME ZONE ${REPORT_TIME_ZONE})::int AS dow,
             extract(hour FROM hours.hour_start AT TIME ZONE ${REPORT_TIME_ZONE})::int AS hour,
             count(*)::int AS hours,
             coalesce(sum(u.seconds), 0)::float8 AS seconds
      FROM scope
      CROSS JOIN hours
      LEFT JOIN usage u ON u.branch_id = scope.id AND u.hour_start = hours.hour_start
      GROUP BY 1, 2, 3`;
    return rows.map((r) => ({ branchId: r.branch_id, dow: r.dow, hour: r.hour, hours: r.hours, seconds: r.seconds }));
  }
}
