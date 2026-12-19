"use client";

import type { ReportOverview } from "@/types/reports";
import { ChartCard, type ChartTable } from "./ChartCard";
import { ColumnChart, type ColumnPoint } from "./ColumnChart";
import { MeterList, type MeterRow } from "./MeterList";
import { OccupancyHeatmap } from "./OccupancyHeatmap";
import {
  bucketTick,
  bucketTitle,
  DAY_LABELS,
  downloadCsv,
  formatCompactVnd,
  formatCount,
  formatPercentTick,
  formatRate,
  formatVnd,
  hourRange,
} from "./report-format";

const GRANULARITY_TITLE = { day: "ngày", week: "tuần", month: "tháng" } as const;

/** Màu theo loại doanh thu (FRONTEND_RULES mục 2, bảng màu biểu đồ): giữ nguyên ở mọi biểu đồ của trang. */
const TYPE_COLORS = {
  seat: "var(--chart-series-1)",
  order: "var(--chart-series-2)",
  membership: "var(--chart-series-3)",
} as const;
const TYPE_SERIES = [
  { label: "Phiên ngồi", color: TYPE_COLORS.seat },
  { label: "Canteen", color: TYPE_COLORS.order },
  { label: "Gói tháng", color: TYPE_COLORS.membership },
];
/** Công suất là số liệu về ghế ngồi: cùng màu với "Phiên ngồi". */
const OCCUPANCY_COLOR = "var(--chart-series-1)";

const share = (part: number, total: number) => (total > 0 ? part / total : 0);
const shareText = (part: number, total: number) => formatRate(total > 0 ? part / total : null);

/** Các biểu đồ của báo cáo. `scope`: mã chi nhánh hoặc "toan-chuoi", dùng đặt tên file CSV. */
export function ReportCharts({ report, scope }: { report: ReportOverview; scope: string }) {
  const { revenue, occupancy, range } = report;
  const g = range.granularity;
  const fileName = (name: string) => `bao-cao_${scope}_${range.from}_${range.to}_${name}.csv`;
  const download = (table: ChartTable) => downloadCsv(table.csvFilename, table.header, table.csvRows);

  // 01. Doanh thu theo thời gian
  const revenuePoints: ColumnPoint[] = revenue.series.map((p) => ({
    key: p.bucket,
    tick: bucketTick(p.bucket, g),
    value: p.total,
    title: bucketTitle(p.bucket, g),
    display: formatVnd(p.total),
    details: [
      { label: "Phiên ngồi", value: formatVnd(p.seat), color: TYPE_COLORS.seat },
      { label: "Canteen", value: formatVnd(p.order), color: TYPE_COLORS.order },
      { label: "Gói tháng", value: formatVnd(p.membership), color: TYPE_COLORS.membership },
      { label: "Hóa đơn", value: formatCount(p.invoiceCount) },
    ],
    segments: [
      { value: p.seat, color: TYPE_COLORS.seat },
      { value: p.order, color: TYPE_COLORS.order },
      { value: p.membership, color: TYPE_COLORS.membership },
    ],
  }));
  const revenueTable: ChartTable = {
    header: ["Kỳ", "Phiên ngồi", "Canteen", "Gói tháng", "Tổng", "Số hóa đơn"],
    rows: revenue.series.map((p) => [
      bucketTitle(p.bucket, g),
      formatVnd(p.seat),
      formatVnd(p.order),
      formatVnd(p.membership),
      formatVnd(p.total),
      formatCount(p.invoiceCount),
    ]),
    csvRows: revenue.series.map((p) => [p.bucket, p.seat, p.order, p.membership, p.total, p.invoiceCount]),
    csvFilename: fileName(`doanh-thu-theo-${g}`),
    numericColumns: [1, 2, 3, 4, 5],
  };

  // 02. Cơ cấu doanh thu
  const typeParts = [
    { key: "seat", label: "Phiên ngồi", value: revenue.byType.seat, color: TYPE_COLORS.seat },
    { key: "order", label: "Canteen", value: revenue.byType.order, color: TYPE_COLORS.order },
    { key: "membership", label: "Gói tháng", value: revenue.byType.membership, color: TYPE_COLORS.membership },
  ].sort((a, b) => b.value - a.value);
  const methodParts = [
    { key: "cash", label: "Tiền mặt", value: revenue.byMethod.cash },
    { key: "bank", label: "Chuyển khoản", value: revenue.byMethod.bankTransfer },
  ].sort((a, b) => b.value - a.value);
  const toMeter = (parts: { key: string; label: string; value: number; color?: string }[]): MeterRow[] =>
    parts.map((p) => ({
      key: p.key,
      label: p.label,
      color: p.color,
      fraction: share(p.value, revenue.total),
      value: formatVnd(p.value),
      note: shareText(p.value, revenue.total),
    }));
  const mixTable: ChartTable = {
    header: ["Nhóm", "Khoản", "Số tiền", "Tỉ trọng"],
    rows: [
      ...typeParts.map((p) => ["Theo loại", p.label, formatVnd(p.value), shareText(p.value, revenue.total)]),
      ...methodParts.map((p) => ["Theo phương thức", p.label, formatVnd(p.value), shareText(p.value, revenue.total)]),
    ],
    csvRows: [
      ...typeParts.map((p) => ["Theo loại", p.label, p.value, share(p.value, revenue.total)]),
      ...methodParts.map((p) => ["Theo phương thức", p.label, p.value, share(p.value, revenue.total)]),
    ],
    csvFilename: fileName("co-cau-doanh-thu"),
    numericColumns: [2, 3],
  };

  // 03. Công suất theo giờ trong ngày
  const hourPoints: ColumnPoint[] = occupancy.byHour.map((h) => ({
    key: String(h.hour),
    tick: String(h.hour).padStart(2, "0"),
    value: (h.rate ?? 0) * 100,
    title: hourRange(h.hour),
    display: formatRate(h.rate),
  }));
  const hourTable: ChartTable = {
    header: ["Giờ", "Công suất trung bình"],
    rows: occupancy.byHour.map((h) => [<span key="h" className="font-mono">{hourRange(h.hour)}</span>, formatRate(h.rate)]),
    csvRows: occupancy.byHour.map((h) => [hourRange(h.hour), h.rate ?? ""]),
    csvFilename: fileName("cong-suat-theo-gio"),
    numericColumns: [1],
  };

  // 04. Bản đồ nhiệt thứ × giờ
  const heatTable: ChartTable = {
    header: ["Thứ", "Giờ", "Công suất trung bình"],
    rows: occupancy.heatmap.map((c) => [
      DAY_LABELS[c.dow - 1],
      <span key="h" className="font-mono">{hourRange(c.hour)}</span>,
      formatRate(c.rate),
    ]),
    csvRows: occupancy.heatmap.map((c) => [DAY_LABELS[c.dow - 1], hourRange(c.hour), c.rate ?? ""]),
    csvFilename: fileName("cong-suat-thu-gio"),
    numericColumns: [2],
  };

  // 05–06. So sánh chi nhánh (chỉ báo cáo toàn chuỗi)
  const showBranches = report.branchId === null && report.branches.length > 1;
  const maxBranchRevenue = Math.max(0, ...report.branches.map((b) => b.revenue));
  const branchLabel = (b: ReportOverview["branches"][number]) => (
    <>
      <span className="font-mono text-neutral-600">[{b.code}]</span> {b.name}
    </>
  );
  const branchTable: ChartTable = {
    header: ["Mã", "Chi nhánh", "Doanh thu", "Lượt phiên", "Công suất", "Sức chứa"],
    rows: report.branches.map((b) => [
      <span key="c" className="font-mono">{b.code}</span>,
      b.name,
      formatVnd(b.revenue),
      formatCount(b.sessionCount),
      formatRate(b.occupancyRate),
      formatCount(b.capacity),
    ]),
    csvRows: report.branches.map((b) => [b.code, b.name, b.revenue, b.sessionCount, b.occupancyRate ?? "", b.capacity]),
    csvFilename: fileName("so-sanh-chi-nhanh"),
    numericColumns: [2, 3, 4, 5],
  };

  return (
    <div className="flex flex-col gap-4">
      <ChartCard
        index={1}
        title={`Doanh thu theo ${GRANULARITY_TITLE[g]}`}
        description="Hóa đơn đã thu, xếp theo ngày thu tiền (giờ Việt Nam), chia theo loại. Gói tháng ghi doanh thu một lần vào ngày bán, tại chi nhánh bán. Không gồm hóa đơn đã hủy, hóa đơn chưa thu và phí trễ hạn sách (trừ vào tiền cọc, không lập hóa đơn). Rê chuột lên cột để xem số tiền."
        table={revenueTable}
        onDownload={download}
      >
        <ColumnChart
          points={revenuePoints}
          series={TYPE_SERIES}
          formatTick={formatCompactVnd}
          yAxisWidth={52}
          label={`Doanh thu theo ${GRANULARITY_TITLE[g]}, cột chồng theo loại: phiên ngồi, canteen, gói tháng`}
        />
      </ChartCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          index={2}
          title="Cơ cấu doanh thu"
          description="Tỉ trọng trên tổng doanh thu đã thu, theo loại hóa đơn và theo cách khách trả tiền."
          table={mixTable}
          onDownload={download}
        >
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2.5">
              <p className="text-xs font-semibold text-neutral-600">Theo loại</p>
              <MeterList label="Doanh thu theo loại" rows={toMeter(typeParts)} />
            </div>
            <div className="flex flex-col gap-2.5">
              <p className="text-xs font-semibold text-neutral-600">Theo phương thức</p>
              <MeterList label="Doanh thu theo phương thức thanh toán" rows={toMeter(methodParts)} />
            </div>
          </div>
        </ChartCard>

        <ChartCard
          index={3}
          title="Công suất theo giờ trong ngày"
          description="Trung bình mọi ngày trong khoảng: giờ-ghế đã dùng / (sức chứa × số giờ). Tính phiên đang mở và đã đóng, bỏ phiên hủy. Dùng sức chứa hiện tại của chi nhánh (không lưu lịch sử thay đổi), chi nhánh mở 24/24, tính đến hết giờ trọn gần nhất."
          table={hourTable}
          onDownload={download}
        >
          <ColumnChart
            points={hourPoints}
            color={OCCUPANCY_COLOR}
            formatTick={formatPercentTick}
            yAxisWidth={40}
            label="Công suất trung bình theo giờ trong ngày"
          />
        </ChartCard>
      </div>

      <ChartCard
        index={4}
        title="Công suất theo thứ và giờ"
        description="Ô càng đậm càng đông, dùng để thấy giờ vắng, giờ đông trong tuần. Rê chuột, chạm hoặc dùng phím mũi tên để đọc từng ô. Ô trắng: ngày đó không nằm trong khoảng, hoặc giờ chưa tới."
        table={heatTable}
        onDownload={download}
      >
        <OccupancyHeatmap cells={occupancy.heatmap} />
      </ChartCard>

      {showBranches && (
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard
            index={5}
            title="Doanh thu theo chi nhánh"
            description="Doanh thu đã thu của từng chi nhánh; số nhỏ là tỉ trọng trên tổng toàn chuỗi."
            table={branchTable}
            onDownload={download}
          >
            <MeterList
              label="Doanh thu theo chi nhánh"
              rows={[...report.branches]
                .sort((a, b) => b.revenue - a.revenue)
                .map((b) => ({
                  key: b.id,
                  label: branchLabel(b),
                  fraction: share(b.revenue, maxBranchRevenue),
                  value: formatVnd(b.revenue),
                  note: shareText(b.revenue, revenue.total),
                }))}
            />
          </ChartCard>
          <ChartCard
            index={6}
            title="Công suất theo chi nhánh"
            description="Công suất trung bình cả khoảng của từng chi nhánh; thanh đầy = 100% sức chứa. Số nhỏ là lượt phiên ngồi."
            table={branchTable}
            onDownload={download}
          >
            <MeterList
              label="Công suất trung bình theo chi nhánh"
              rows={[...report.branches]
                .sort((a, b) => (b.occupancyRate ?? -1) - (a.occupancyRate ?? -1))
                .map((b) => ({
                  key: b.id,
                  label: branchLabel(b),
                  fraction: b.occupancyRate ?? 0,
                  color: OCCUPANCY_COLOR,
                  value: formatRate(b.occupancyRate),
                  note: `${formatCount(b.sessionCount)} lượt`,
                }))}
            />
          </ChartCard>
        </div>
      )}
    </div>
  );
}
