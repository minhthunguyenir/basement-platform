import type { ReactNode } from "react";

export interface MeterRow {
  key: string;
  label: ReactNode;
  /** Độ dài thanh, 0–1. */
  fraction: number;
  /** Số chính ở cuối dòng, đã định dạng. */
  value: string;
  /** Số phụ (vd. tỉ trọng), đã định dạng. */
  note?: string;
  /** Màu thanh (biến CSS); mặc định ink. Dùng màu chuỗi khi dòng là một loại đã có màu ở biểu đồ khác. */
  color?: string;
}

/**
 * Danh sách thanh ngang một màu: tên, thanh, số trên mỗi dòng, các thanh thẳng hàng một đường gốc. Dùng cho
 * cơ cấu doanh thu (so sánh các phần với nhau) và so sánh chi nhánh. Trên mobile thanh xuống dưới tên.
 * Không cần tooltip: mọi số đều in sẵn.
 */
export function MeterList({ rows, label }: { rows: MeterRow[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[9rem_minmax(0,1fr)_10.5rem]">
          <span className="min-w-0 truncate text-sm">{row.label}</span>
          <span className="order-last col-span-2 block h-2.5 bg-concrete sm:order-none sm:col-span-1" aria-hidden>
            {row.fraction > 0 && (
              <span
                className="block h-full rounded-r-[4px]"
                style={{
                  width: `${Math.max(0.5, Math.min(1, row.fraction) * 100)}%`,
                  backgroundColor: row.color ?? "var(--ink-primary)",
                }}
              />
            )}
          </span>
          <span className="text-right text-sm whitespace-nowrap">
            <span className="font-mono font-semibold">{row.value}</span>
            {row.note && <span className="ml-2 font-mono text-xs text-neutral-600">{row.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
