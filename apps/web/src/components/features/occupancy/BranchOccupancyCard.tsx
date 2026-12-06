import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { BranchOccupancy } from "@/types/occupancy";

/** Khung thẻ dùng chung cho thẻ thật và Skeleton, để lúc tải không bị nhảy bố cục. */
const CARD = "flex min-h-52 flex-col gap-4 border border-hairline bg-white p-5";

/** Số chỗ trống của một chi nhánh. */
export function BranchOccupancyCard({ branch, index }: { branch: BranchOccupancy; index: number }) {
  const free = Math.max(0, branch.freeSeats);
  const full = free === 0;
  const usedPercent = Math.min(100, Math.round((branch.activeSessions / branch.capacity) * 100));

  return (
    <article className={CARD} aria-label={`${branch.branchName}: còn ${free} chỗ trống`}>
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-xs text-neutral-600">
            [{String(index + 1).padStart(2, "0")} {branch.branchCode}]
          </span>
          <h2 className="text-lg font-bold">{branch.branchName}</h2>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold",
            full ? "border-signal bg-signal/10 text-signal" : "border-hairline bg-concrete",
          )}
        >
          <span aria-hidden className={cn("size-2 rounded-full", full ? "bg-signal" : "bg-available")} />
          {full ? "Hết chỗ" : "Còn chỗ"}
        </span>
      </header>

      <p className="flex items-baseline gap-2">
        <span className={cn("font-mono text-5xl font-bold", full && "text-signal")}>{free}</span>
        <span className="text-sm text-neutral-600">chỗ trống</span>
      </p>

      <div className="mt-auto flex flex-col gap-2">
        <div
          role="progressbar"
          aria-label="Mức sử dụng"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={usedPercent}
          className="h-2 overflow-hidden rounded-[2px] bg-concrete"
        >
          <div className="h-full bg-ink transition-[width] duration-500" style={{ width: `${usedPercent}%` }} />
        </div>
        <p className="font-mono text-xs text-neutral-600">
          {branch.activeSessions}/{branch.capacity} đang ngồi · {usedPercent}%
        </p>
      </div>
    </article>
  );
}

export function BranchOccupancyCardSkeleton() {
  return (
    <div className={CARD}>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-6 w-40" />
      </div>
      <Skeleton className="h-12 w-24" />
      <div className="mt-auto flex flex-col gap-2">
        <Skeleton className="h-2 w-full" />
        <Skeleton className="h-4 w-32" />
      </div>
    </div>
  );
}
