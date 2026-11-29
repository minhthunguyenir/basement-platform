import { cn } from "@/lib/utils";
import type { LiveStatus } from "./useLiveOccupancy";

const LABELS: Record<LiveStatus, string> = {
  connecting: "Đang kết nối",
  live: "Trực tiếp",
  reconnecting: "Đang kết nối lại",
  paused: "Tạm dừng",
};

const timeFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

/** Trạng thái kết nối thời gian thực và lúc máy chủ đếm số chỗ gần nhất. */
export function ConnectionBadge({ status, observedAt }: { status: LiveStatus; observedAt?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="inline-flex items-center gap-2 rounded-full border border-hairline bg-white px-3 py-1">
        <span
          aria-hidden
          className={cn(
            "size-2 rounded-full",
            status === "live" ? "animate-pulse bg-available" : status === "paused" ? "bg-occupied" : "bg-signal",
          )}
        />
        <span className="font-semibold">{LABELS[status]}</span>
      </span>
      {observedAt && (
        <span className="text-neutral-600">
          Cập nhật lúc <span className="font-mono">{timeFormat.format(new Date(observedAt))}</span>
        </span>
      )}
    </div>
  );
}
