"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { DAY_LABELS, DAY_SHORT, formatRate, hourRange } from "./report-format";

type Cell = { dow: number; hour: number; rate: number | null };

/** 5 bậc của thang liên tục một sắc độ (blue, nhạt → đậm), token trong globals.css (FRONTEND_RULES mục 2). */
/** Bề rộng tooltip nổi (px). */
const TIP_WIDTH = 168;

const STEPS = ["var(--chart-seq-1)", "var(--chart-seq-2)", "var(--chart-seq-3)", "var(--chart-seq-4)", "var(--chart-seq-5)"] as const;

/** Mốc trên của thang màu: làm tròn lên bội số 5% của ô cao nhất, để thang dùng hết các bậc. */
function scaleTop(cells: Cell[]): number {
  const max = Math.max(0, ...cells.map((c) => c.rate ?? 0));
  return Math.max(0.05, Math.ceil(max * 20) / 20);
}

function stepOf(rate: number, top: number): number {
  return Math.min(STEPS.length - 1, Math.floor((rate / top) * STEPS.length - 1e-9));
}

function fillOf(rate: number | null, top: number): string | undefined {
  if (rate === null || rate === 0) return undefined;
  return STEPS[stepOf(rate, top)];
}

/**
 * Bản đồ nhiệt thứ × giờ: công suất trung bình của từng ô 1 giờ (giờ VN). Một sắc độ blue, 5 bậc chia đều từ 0 đến
 * ô cao nhất (có chú giải thang); ô 0% màu nền xám, ô chưa có giờ nào (ngày không nằm trong khoảng, hoặc giờ chưa
 * tới) để trắng. Rê chuột / chạm / Tab rồi phím mũi tên để đọc từng ô (tooltip nổi ngay trên ô).
 */
export function OccupancyHeatmap({ cells }: { cells: Cell[] }) {
  const [active, setActive] = useState<{ dow: number; hour: number; left: number; top: number } | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef(new Map<string, HTMLSpanElement>());

  /** Chọn một ô và đặt tooltip ngay phía trên ô đó (canh trong khung, không tràn ngang). */
  function activate(dow: number, hour: number) {
    const cell = cellRefs.current.get(`${dow}:${hour}`);
    const width = wrapperRef.current?.clientWidth ?? 0;
    if (!cell) return;
    const center = cell.offsetLeft + cell.offsetWidth / 2;
    setActive({ dow, hour, left: Math.max(0, Math.min(center - TIP_WIDTH / 2, width - TIP_WIDTH)), top: cell.offsetTop });
  }
  const top = scaleTop(cells);
  const byKey = new Map(cells.map((c) => [`${c.dow}:${c.hour}`, c.rate]));
  const rateAt = (dow: number, hour: number) => byKey.get(`${dow}:${hour}`) ?? null;
  const hasMissing = cells.some((c) => c.rate === null);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const current = active ?? { dow: 1, hour: 0 };
    const moves: Record<string, { dow: number; hour: number }> = {
      ArrowRight: { dow: current.dow, hour: Math.min(23, current.hour + 1) },
      ArrowLeft: { dow: current.dow, hour: Math.max(0, current.hour - 1) },
      ArrowDown: { dow: Math.min(7, current.dow + 1), hour: current.hour },
      ArrowUp: { dow: Math.max(1, current.dow - 1), hour: current.hour },
    };
    const next = active ? moves[event.key] : event.key.startsWith("Arrow") ? current : undefined;
    if (next) {
      event.preventDefault();
      activate(next.dow, next.hour);
    } else if (event.key === "Escape") {
      setActive(null);
    }
  }

  const legend = STEPS.map((step, i) => ({
    step,
    label: `${formatRate((top * i) / STEPS.length)}–${formatRate((top * (i + 1)) / STEPS.length)}`,
  }));

  return (
    <div className="flex flex-col gap-3">
      <div ref={wrapperRef} className="relative">
        {active && (
          <div
            role="status"
            className="pointer-events-none absolute z-10 border border-hairline bg-white px-3 py-2 text-xs shadow-sm"
            style={{ left: active.left, top: active.top, width: TIP_WIDTH, transform: "translateY(calc(-100% - 6px))" }}
          >
            <p className="font-mono text-sm font-semibold text-ink">{formatRate(rateAt(active.dow, active.hour))}</p>
            <p className="text-neutral-600">
              {DAY_LABELS[active.dow - 1]} · <span className="font-mono">{hourRange(active.hour)}</span>
            </p>
            {rateAt(active.dow, active.hour) === null && <p className="text-neutral-600">Chưa có giờ nào trong khoảng</p>}
          </div>
        )}
        <div
          role="img"
          aria-label="Bản đồ nhiệt công suất theo thứ và giờ. Xem đủ số liệu ở nút Bảng số liệu."
          tabIndex={0}
          onKeyDown={onKeyDown}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
          className="grid grid-cols-[1.75rem_repeat(24,minmax(0,1fr))] gap-[2px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal"
        >
          <span />
          {Array.from({ length: 8 }, (_, i) => i * 3).map((hour) => (
            <span
              key={hour}
              style={{ gridColumn: `${hour + 2} / span 3` }}
              className="font-mono text-[10px] text-neutral-600 tabular-nums sm:text-[11px]"
            >
              {String(hour).padStart(2, "0")}
            </span>
          ))}
          {DAY_SHORT.map((day, d) => {
            const dow = d + 1;
            return [
              <span key={`label-${dow}`} className="flex items-center font-mono text-[11px] text-neutral-600">
                {day}
              </span>,
              ...Array.from({ length: 24 }, (_, hour) => {
                const rate = rateAt(dow, hour);
                const isActive = active?.dow === dow && active.hour === hour;
                return (
                  <span
                    key={`${dow}-${hour}`}
                    ref={(el) => {
                      if (el) cellRefs.current.set(`${dow}:${hour}`, el);
                      else cellRefs.current.delete(`${dow}:${hour}`);
                    }}
                    onPointerEnter={() => activate(dow, hour)}
                    onPointerDown={() => activate(dow, hour)}
                    className={cn(
                      "h-4 rounded-[2px] sm:h-6",
                      rate === null ? "border border-hairline bg-white" : rate === 0 ? "bg-concrete" : undefined,
                      isActive && "outline-2 outline-offset-1 outline-ink",
                    )}
                    style={{ backgroundColor: fillOf(rate, top) }}
                  />
                );
              }),
            ];
          })}
        </div>

      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-600" aria-label="Chú giải thang màu">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-[2px] bg-concrete" /> <span className="font-mono">0%</span>
        </span>
        {legend.map((item) => (
          <span key={item.step} className="flex items-center gap-1.5">
            <span
              className="size-3 rounded-[2px]"
              style={{ backgroundColor: item.step }}
            />
            <span className="font-mono">{item.label}</span>
          </span>
        ))}
        {hasMissing && (
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-[2px] border border-hairline bg-white" /> Chưa có giờ nào
          </span>
        )}
      </div>
    </div>
  );
}
