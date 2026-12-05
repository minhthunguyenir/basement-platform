import type { Metadata } from "next";
import { Suspense } from "react";
import { BranchOccupancyCardSkeleton } from "@/components/features/occupancy/BranchOccupancyCard";
import { OccupancyDashboard } from "@/components/features/occupancy/OccupancyDashboard";

export const metadata: Metadata = {
  title: "Chỗ trống · Basement",
  description: "Số chỗ trống thời gian thực tại các chi nhánh Basement",
};

/** Trang công khai, đang là trang chủ (xem app/page.tsx): ai cũng xem được, không cần đăng nhập. */
export default function OccupancyPage() {
  return (
    // OccupancyDashboard đọc ?branch= trên URL (useSearchParams), nên cần Suspense để phần còn lại được prerender.
    <Suspense fallback={<DashboardFallback />}>
      <OccupancyDashboard />
    </Suspense>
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
