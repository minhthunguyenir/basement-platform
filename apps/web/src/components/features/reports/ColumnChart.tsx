"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export interface ColumnPoint {
  key: string;
  /** Nhãn ngắn dưới trục. */
  tick: string;
  value: number;
  /** Tiêu đề tooltip (vd. "Thứ Hai 02/11/2026"). */
  title: string;
  /** Giá trị chính trong tooltip, đã định dạng. */
  display: string;
  /** Dòng phụ trong tooltip (vd. chia theo loại). Có `color` thì có vạch màu chuỗi phía trước. */
  details?: { label: string; value: string; color?: string }[];
  /**
   * Cột chồng: các đoạn từ dưới lên, tổng phải bằng `value`. Bỏ trống = một màu ink. Màu là biến CSS
   * (`var(--chart-series-n)`), theo đúng thứ tự trong `series` của biểu đồ.
   */
  segments?: { value: number; color: string }[];
}

export interface ColumnSeries {
  label: string;
  color: string;
}

const PLOT_HEIGHT = 200;
const X_AXIS_BAND = 24;
const TOP_PAD = 18;
const MAX_BAR = 24;
const RADIUS = 4;
const TICK_COUNT = 4;
/** Khe nền 2px giữa các đoạn của cột chồng. */
const SEGMENT_GAP = 2;

/** Bước "đẹp" (1, 2, 2.5, 5 × 10^k) để trục có số tròn. */
function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

/** Cột bo 4px ở đầu dữ liệu, vuông ở chân (đường cơ sở). */
function columnPath(x: number, y: number, width: number, height: number): string {
  const r = Math.min(RADIUS, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Đoạn dưới vuông cả hai đầu (chỉ đoạn trên cùng bo đầu dữ liệu). */
function rectPath(x: number, y: number, width: number, height: number): string {
  return `M${x},${y}H${x + width}V${y + height}H${x}Z`;
}

/**
 * Biểu đồ cột, vẽ bằng SVG theo bề rộng khung (không tràn ngang trên mobile). Cột mảnh (≤ 24px), khe 2px; lưới và
 * trục là đường mảnh liền. Một chuỗi: màu ink. Cột chồng (`series` + `segments`): mỗi đoạn một màu, khe nền 2px giữa
 * các đoạn, có chú giải phía trên. Chỉ ghi số (tổng) ở cột cao nhất; các giá trị khác xem bằng tooltip (rê chuột,
 * chạm, hoặc Tab rồi phím mũi tên) và ở bảng số liệu.
 */
export function ColumnChart({
  points,
  formatTick,
  yAxisWidth = 48,
  label,
  series,
  color = "var(--ink-primary)",
  emptyText = "Không có dữ liệu trong khoảng này.",
}: {
  points: ColumnPoint[];
  /** Chú giải của cột chồng, theo thứ tự đoạn từ dưới lên. */
  series?: ColumnSeries[];
  /** Màu cột một chuỗi. */
  color?: string;
  formatTick: (value: number) => string;
  yAxisWidth?: number;
  /** Mô tả ngắn cho trình đọc màn hình. */
  label: string;
  emptyText?: string;
}) {
  const [containerRef, width] = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const max = Math.max(0, ...points.map((p) => p.value));
  const step = max > 0 ? niceStep(max / TICK_COUNT) : 1;
  const yMax = max > 0 ? Math.ceil(max / step) * step : 1;
  const ticks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);
  const peak = max > 0 ? points.findIndex((p) => p.value === max) : -1;

  const plotWidth = Math.max(0, width - yAxisWidth - 4);
  const band = points.length > 0 ? plotWidth / points.length : 0;
  const barWidth = Math.max(1, Math.min(MAX_BAR, band >= 4 ? band - 2 : band * 0.6, band * 0.7));
  const y = (value: number) => TOP_PAD + PLOT_HEIGHT - (value / yMax) * PLOT_HEIGHT;
  const xCenter = (i: number) => yAxisWidth + band * i + band / 2;

  // Nhãn trục X: cách đều để không chồng nhau (ước lượng ~6,5px mỗi ký tự font-mono 11px).
  const longestTick = Math.max(1, ...points.map((p) => p.tick.length));
  const tickEvery = band > 0 ? Math.max(1, Math.ceil((longestTick * 6.5 + 8) / band)) : 1;

  function pick(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const index = Math.floor((event.clientX - rect.left - yAxisWidth) / band);
    setActive(index >= 0 && index < points.length ? index : null);
  }

  function onKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (points.length === 0) return;
    const current = active ?? -1;
    const next =
      event.key === "ArrowRight" ? Math.min(points.length - 1, current + 1)
      : event.key === "ArrowLeft" ? Math.max(0, current <= 0 ? 0 : current - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? points.length - 1
      : null;
    if (next !== null) {
      event.preventDefault();
      setActive(next);
    } else if (event.key === "Escape") {
      setActive(null);
    }
  }

  const activePoint = active !== null ? points[active] : null;
  const svgHeight = TOP_PAD + PLOT_HEIGHT + X_AXIS_BAND;

  return (
    <div className="flex flex-col gap-2">
      {series && (
        <ul aria-label="Chú giải" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600">
          {series.map((s) => (
            <li key={s.label} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-[2px]" style={{ backgroundColor: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div ref={containerRef} className="relative w-full" style={{ height: svgHeight }}>
        {max === 0 && (
          <p className="absolute inset-x-0 top-1/3 text-center text-sm text-neutral-600">{emptyText}</p>
        )}
        {width > 0 && (
          <svg
            width={width}
            height={svgHeight}
            role="img"
            aria-label={`${label}. Dùng phím mũi tên để đọc từng cột; xem đủ số liệu ở nút Bảng số liệu.`}
            tabIndex={0}
            className="block touch-pan-y focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={() => setActive(null)}
            onKeyDown={onKeyDown}
            onBlur={() => setActive(null)}
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={yAxisWidth}
                  x2={width}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke={tick === 0 ? "var(--border-hairline)" : "var(--surface-concrete)"}
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text
                  x={yAxisWidth - 6}
                  y={y(tick)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-neutral-600 font-mono text-[11px] tabular-nums"
                >
                  {formatTick(tick)}
                </text>
              </g>
            ))}

            {activePoint && active !== null && (
              <rect x={yAxisWidth + band * active} y={TOP_PAD} width={band} height={PLOT_HEIGHT} fill="var(--surface-concrete)" opacity={0.6} />
            )}

            {points.map((p, i) => {
              if (p.value <= 0) return null;
              const x = xCenter(i) - barWidth / 2;
              const baseline = TOP_PAD + PLOT_HEIGHT;
              if (!p.segments) {
                const top = y(p.value);
                return <path key={p.key} d={columnPath(x, top, barWidth, baseline - top)} fill={color} />;
              }
              const visible = p.segments.filter((s) => s.value > 0);
              let below = 0;
              return (
                <g key={p.key}>
                  {visible.map((s, j) => {
                    const bottom = y(below);
                    below += s.value;
                    const top = y(below);
                    // Khe nền 2px phía trên mỗi đoạn, trừ đoạn trên cùng.
                    const last = j === visible.length - 1;
                    const height = bottom - top - (last ? 0 : SEGMENT_GAP);
                    if (height < 0.5) return null;
                    const d = last ? columnPath(x, top, barWidth, height) : rectPath(x, top + SEGMENT_GAP, barWidth, height);
                    return <path key={j} d={d} fill={s.color} />;
                  })}
                </g>
              );
            })}

            {peak >= 0 && (
              <text
                x={Math.min(Math.max(xCenter(peak), yAxisWidth + 24), width - 24)}
                y={y(points[peak].value) - 5}
                textAnchor="middle"
                className="fill-ink font-mono text-[11px] font-semibold"
              >
                {points[peak].display}
              </text>
            )}

            {points.map((p, i) =>
              i % tickEvery === 0 ? (
                <text
                  key={p.key}
                  x={xCenter(i)}
                  y={TOP_PAD + PLOT_HEIGHT + 16}
                  textAnchor="middle"
                  className="fill-neutral-600 font-mono text-[11px] tabular-nums"
                >
                  {p.tick}
                </text>
              ) : null,
            )}
          </svg>
        )}

        {activePoint && active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute z-10 w-max max-w-[14rem] border border-hairline bg-white px-3 py-2 text-xs shadow-sm"
            style={{
              left: Math.min(Math.max(xCenter(active) - 80, 0), Math.max(0, width - 224)),
              top: 0,
            }}
          >
            <p className="font-mono text-sm font-semibold text-ink">{activePoint.display}</p>
            <p className="text-neutral-600">{activePoint.title}</p>
            {activePoint.details && (
              <dl className="mt-1 flex flex-col gap-0.5">
                {activePoint.details.map((d) => (
                  <div key={d.label} className="flex justify-between gap-4">
                    <dt className="flex items-center gap-1.5 text-neutral-600">
                      {d.color && <span aria-hidden className="h-0.5 w-2.5" style={{ backgroundColor: d.color }} />}
                      {d.label}
                    </dt>
                    <dd className="font-mono text-ink">{d.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
