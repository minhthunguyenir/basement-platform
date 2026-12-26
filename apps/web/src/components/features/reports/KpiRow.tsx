import type { ReactNode } from "react";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import type { ReportOverview } from "@/types/reports";
import { formatCount, formatRate, formatVnd } from "./report-format";

function Tile({
  label,
  value,
  note,
  hint,
  hero,
}: {
  label: string;
  value: string;
  /** Số liệu phụ (vd. số hóa đơn). */
  note?: ReactNode;
  /** Câu giải thích, nằm trong tooltip cạnh nhãn. */
  hint?: string;
  hero?: boolean;
}) {
  // Từ cuối của nhãn đi liền với nút "i", để nút không rơi một mình xuống dòng dưới khi ô hẹp.
  const lastSpace = label.lastIndexOf(" ");
  const head = label.slice(0, lastSpace + 1);
  const lastWord = label.slice(lastSpace + 1);
  return (
    <div className="flex h-full min-w-0 flex-col gap-1 border border-hairline bg-white p-4">
      <span className="text-xs text-neutral-600">
        {head}
        <span className="whitespace-nowrap">
          {lastWord}
          {hint && (
            <InfoTooltip label={`Giải thích: ${label}`} className="ml-1.5 -translate-y-px">
              {hint}
            </InfoTooltip>
          )}
        </span>
      </span>
      {/* Không cắt bằng "…": số quá dài thì xuống dòng (ở khoảng trắng trước "₫"), để luôn đọc được đủ số. */}
      <span
        className={
          hero
            ? "font-mono text-2xl font-semibold wrap-break-word sm:text-3xl"
            : "font-mono text-xl font-semibold wrap-break-word"
        }
      >
        {value}
      </span>
      {note && <span className="text-xs text-neutral-600">{note}</span>}
    </div>
  );
}

/**
 * Hàng ô số liệu đầu trang. Doanh thu là con số chính (một con số lớn duy nhất).
 * Dưới xl (< 1280px): ô doanh thu chiếm cả hàng, bốn ô còn lại xếp lưới 2×2 (4 cột thì mỗi ô quá hẹp, số bị cắt).
 * Từ xl: một hàng 5 ô.
 */
export function KpiRow({ report }: { report: ReportOverview }) {
  const { revenue, occupancy } = report;
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]">
      <div className="col-span-2 xl:col-span-1">
        <Tile
          hero
          label="Doanh thu đã thu"
          value={formatVnd(revenue.total)}
          note={`${formatCount(revenue.invoiceCount)} hóa đơn`}
          hint="Tổng các hóa đơn đã thu trong khoảng, theo ngày thu tiền. Không tính hóa đơn 0 ₫ (gói tháng phủ), hóa đơn hủy và phí trễ hạn sách."
        />
      </div>
      <Tile
        label="Chưa thu"
        value={formatVnd(revenue.unpaid.amount)}
        note={`${formatCount(revenue.unpaid.count)} hóa đơn`}
        hint="Hóa đơn lập trong khoảng nhưng chưa thu tiền (vd. khách về chưa trả). Không tính vào doanh thu."
      />
      <Tile
        label="Lượt phiên ngồi"
        value={formatCount(occupancy.sessionCount)}
        hint="Số phiên ngồi bắt đầu trong khoảng, gồm phiên đang mở; không tính phiên hủy."
      />
      <Tile
        label="Công suất trung bình"
        value={formatRate(occupancy.averageRate)}
        note={
          <>
            Đã dùng {formatCount(Math.round(occupancy.usedSeatHours))} / {formatCount(occupancy.availableSeatHours)}{" "}
            <span className="whitespace-nowrap">giờ-ghế</span>
          </>
        }
        hint="Giờ-ghế đã dùng / (sức chứa × số giờ đã trôi qua trong khoảng), tính trên sức chứa hiện tại. Một giờ-ghế là một chỗ ngồi được dùng trong một giờ."
      />
      <Tile
        label="Sức chứa hiện tại"
        value={`${formatCount(report.capacity)} chỗ`}
        note={`${report.range.days} ngày`}
        hint="Tổng sức chứa các chi nhánh đang hoạt động trong phạm vi báo cáo. Chi nhánh đã khóa không có trong báo cáo."
      />
    </div>
  );
}
