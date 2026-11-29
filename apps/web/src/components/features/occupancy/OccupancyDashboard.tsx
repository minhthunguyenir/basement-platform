"use client";

import { Button } from "@/components/ui/button";
import { BranchFolderTabs, useSelectedBranchCode } from "@/components/layout/BranchFolderTabs";
import { compareBranchCodes } from "@/lib/constants";
import { BranchOccupancyCard, BranchOccupancyCardSkeleton } from "./BranchOccupancyCard";
import { ConnectionBadge } from "./ConnectionBadge";
import { useLiveOccupancy } from "./useLiveOccupancy";

const GRID = "grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3";

/**
 * Bảng số chỗ trống công khai (không cần đăng nhập). Dùng useSearchParams (qua BranchFolderTabs):
 * trang phải bọc trong <Suspense>.
 */
export function OccupancyDashboard() {
  const occupancy = useLiveOccupancy();
  const selected = useSelectedBranchCode();

  const branches = [...(occupancy.data?.branches ?? [])].sort((a, b) => compareBranchCodes(a.branchCode, b.branchCode));
  const shown = selected ? branches.filter((b) => b.branchCode === selected) : branches;
  const totalFree = branches.reduce((sum, b) => sum + Math.max(0, b.freeSeats), 0);
  const totalCapacity = branches.reduce((sum, b) => sum + b.capacity, 0);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="font-mono text-xs text-neutral-600">/ Chỗ trống</p>
          <h1 className="text-2xl font-bold">Chỗ trống các chi nhánh</h1>
          {occupancy.data && (
            <p className="text-sm text-neutral-600">
              Toàn chuỗi còn <span className="font-mono font-semibold text-ink">{totalFree}</span>/
              <span className="font-mono">{totalCapacity}</span> chỗ
            </p>
          )}
        </div>
        <ConnectionBadge status={occupancy.status} observedAt={occupancy.data?.observedAt} />
      </div>

      {occupancy.status === "reconnecting" && occupancy.data && (
        <p role="status" className="border border-hairline bg-concrete px-4 py-3 text-sm text-neutral-600">
          Mất kết nối thời gian thực, đang thử lại. Số chỗ đang hiện có thể đã cũ.
        </p>
      )}

      <div className="flex flex-col">
        <BranchFolderTabs
          allLabel="Tất cả"
          branches={branches.map((b) => ({ code: b.branchCode, name: b.branchName }))}
        />
        <div className="border border-hairline bg-blueprint-grid p-4 sm:p-6">
          {!occupancy.data ? (
            occupancy.isError ? (
              <div className="flex flex-col items-start gap-3 bg-white p-5">
                <p role="alert" className="text-sm text-signal">
                  {occupancy.error.message}
                </p>
                <Button onClick={() => void occupancy.refetch()}>Thử lại</Button>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className={GRID}>
                  <BranchOccupancyCardSkeleton />
                  <BranchOccupancyCardSkeleton />
                  <BranchOccupancyCardSkeleton />
                </div>
                <p role="status" className="text-sm text-neutral-600">
                  Đang kết nối máy chủ Basement...
                </p>
              </div>
            )
          ) : shown.length === 0 ? (
            <p className="bg-white p-5 text-sm text-neutral-600">
              Không có chi nhánh mã <span className="font-mono">{selected}</span>.
            </p>
          ) : (
            <div className={GRID}>
              {shown.map((branch) => (
                <BranchOccupancyCard
                  key={branch.branchId}
                  branch={branch}
                  index={branches.findIndex((b) => b.branchId === branch.branchId)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
