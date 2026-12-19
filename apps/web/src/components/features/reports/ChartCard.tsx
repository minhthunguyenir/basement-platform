"use client";

import { useState, type ReactNode } from "react";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { cn } from "@/lib/utils";

export interface ChartTable {
  header: string[];
  /** Ô hiển thị (đã định dạng). */
  rows: ReactNode[][];
  /** Dòng CSV: số để nguyên, không định dạng. */
  csvRows: (string | number)[][];
  csvFilename: string;
  /** Cột số (căn phải, font-mono), theo chỉ số cột. */
  numericColumns?: number[];
}

/**
 * Khung một biểu đồ: tiêu đề (câu giải thích trong tooltip), nút "Bảng số liệu" (bản tương đương của biểu đồ cho người không xem được
 * hình, và nơi đọc mọi giá trị không cần rê chuột) và nút tải CSV.
 */
export function ChartCard({
  index,
  title,
  description,
  table,
  onDownload,
  className,
  children,
}: {
  /** Số thứ tự trong trang, hiện thành "2. Tiêu đề" (giống trang /account). */
  index: number;
  title: string;
  /** Câu giải thích: nằm trong tooltip cạnh tiêu đề, không in ra màn hình. */
  description?: ReactNode;
  table: ChartTable;
  onDownload: (table: ChartTable) => void;
  className?: string;
  children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);

  return (
    <figure className={cn("flex min-w-0 flex-col gap-3 border border-hairline bg-white p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <figcaption className="min-w-0">
          <h2 className="text-lg font-bold">
            {index}. {title}
            {description && (
              <InfoTooltip label={`Giải thích: ${title}`} className="ml-2 -translate-y-0.5">
                {description}
              </InfoTooltip>
            )}
          </h2>
        </figcaption>
        <div className="flex shrink-0 gap-1.5">
          <button
            type="button"
            aria-pressed={showTable}
            onClick={() => setShowTable((v) => !v)}
            className={cn(
              "h-8 rounded-full border px-3 text-xs font-semibold transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
              showTable ? "border-ink bg-ink text-white" : "border-hairline bg-white text-ink hover:bg-concrete",
            )}
          >
            {showTable ? "Biểu đồ" : "Bảng số liệu"}
          </button>
          <button
            type="button"
            onClick={() => onDownload(table)}
            className="h-8 rounded-full border border-hairline bg-white px-3 text-xs font-semibold text-ink transition-colors hover:bg-concrete focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
          >
            Tải CSV
          </button>
        </div>
      </div>
      {showTable ? <DataTable table={table} /> : children}
    </figure>
  );
}

function DataTable({ table }: { table: ChartTable }) {
  const numeric = new Set(table.numericColumns ?? []);
  return (
    <div className="max-h-96 overflow-auto border border-hairline">
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 bg-concrete text-xs text-neutral-600">
          <tr>
            {table.header.map((cell, i) => (
              <th key={cell} scope="col" className={cn("px-3 py-2 font-semibold whitespace-nowrap", numeric.has(i) ? "text-right" : "text-left")}>
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {table.rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) => (
                <td
                  key={i}
                  className={cn("px-3 py-1.5 whitespace-nowrap", numeric.has(i) ? "text-right font-mono tabular-nums" : "text-left")}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
