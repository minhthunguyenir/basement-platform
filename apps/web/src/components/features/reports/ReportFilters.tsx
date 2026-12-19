"use client";

import { InfoTooltip } from "@/components/ui/info-tooltip";
import { cn } from "@/lib/utils";
import type { ReportGranularity } from "@/types/reports";
import { MAX_REPORT_DAYS, RANGE_PRESETS, type RangePreset } from "./report-format";

const GRANULARITY_OPTIONS: { id: ReportGranularity; label: string }[] = [
  { id: "day", label: "Ngày" },
  { id: "week", label: "Tuần" },
  { id: "month", label: "Tháng" },
];

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-9 shrink-0 rounded-full border px-3.5 text-sm transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
        active ? "border-ink bg-ink font-semibold text-white" : "border-hairline bg-white text-ink hover:bg-concrete",
      )}
    >
      {children}
    </button>
  );
}

const dateInput =
  "h-9 rounded-[4px] border border-hairline bg-white px-2 font-mono text-sm text-ink focus:border-ink focus:outline-none";

/**
 * Một hàng bộ lọc phía trên mọi biểu đồ: khoảng ngày (mốc có sẵn trước, ngày tự chọn sau) và độ chia trục
 * doanh thu. Mọi biểu đồ và ô số liệu bên dưới dùng cùng khoảng này.
 */
export function ReportFilters({
  from,
  to,
  today,
  preset,
  granularity,
  problem,
  onPreset,
  onRange,
  onGranularity,
}: {
  from: string;
  to: string;
  today: string;
  preset: RangePreset | null;
  granularity: ReportGranularity;
  problem: string | null;
  onPreset: (preset: RangePreset) => void;
  onRange: (from: string, to: string) => void;
  onGranularity: (granularity: ReportGranularity) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label="Khoảng ngày có sẵn" className="flex flex-wrap gap-1.5">
          {RANGE_PRESETS.map((p) => (
            <Pill key={p.id} active={preset === p.id} onClick={() => onPreset(p.id)}>
              {p.label}
            </Pill>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-sm">
          <label className="sr-only" htmlFor="report-from">
            Từ ngày
          </label>
          <input
            id="report-from"
            type="date"
            value={from}
            max={today}
            onChange={(e) => onRange(e.target.value, to)}
            className={dateInput}
          />
          <span aria-hidden className="text-neutral-600">
            –
          </span>
          <label className="sr-only" htmlFor="report-to">
            Đến ngày
          </label>
          <input
            id="report-to"
            type="date"
            value={to}
            max={today}
            onChange={(e) => onRange(from, e.target.value)}
            className={dateInput}
          />
          <InfoTooltip label="Giải thích khoảng ngày">
            Tối đa {MAX_REPORT_DAYS} ngày, tính cả ngày đầu và ngày cuối. Ranh giới ngày theo giờ Việt Nam.
          </InfoTooltip>
        </div>
        <div role="group" aria-label="Chia doanh thu theo" className="flex items-center gap-1.5">
          <span className="text-xs text-neutral-600">Chia theo</span>
          {GRANULARITY_OPTIONS.map((g) => (
            <Pill key={g.id} active={granularity === g.id} onClick={() => onGranularity(g.id)}>
              {g.label}
            </Pill>
          ))}
        </div>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-signal">
          {problem}
        </p>
      )}
    </div>
  );
}
