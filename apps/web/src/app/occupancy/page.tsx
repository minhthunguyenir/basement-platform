import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BranchOccupancyCardSkeleton } from "@/components/features/occupancy/BranchOccupancyCard";
import { OccupancyDashboard } from "@/components/features/occupancy/OccupancyDashboard";

export const metadata: Metadata = {
  title: "Chỗ trống · Basement",
  description: "Số chỗ trống thời gian thực tại các chi nhánh Basement",
};

/** Trang công khai: ai cũng xem được, không cần đăng nhập. */
export default function OccupancyPage() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <header className="flex items-baseline justify-between border-b border-hairline pb-4">
        <Link href="/" className="text-lg font-bold">
          Basement
        </Link>
        <span className="font-mono text-xs text-neutral-600">/ Chỗ trống</span>
      </header>
      {/* OccupancyDashboard đọc ?branch= trên URL (useSearchParams), nên cần Suspense để phần còn lại được prerender. */}
      <Suspense fallback={<DashboardFallback />}>
        <OccupancyDashboard />
      </Suspense>
    </main>
  );
}

function DashboardFallback() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      <BranchOccupancyCardSkeleton />
      <BranchOccupancyCardSkeleton />
      <BranchOccupancyCardSkeleton />
    </div>
  );
}
