import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportsPageContent } from "@/components/features/reports/ReportsPageContent";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Báo cáo · Basement" };

export default function ReportsPage() {
  return (
    // Đọc ?branch= trên URL (useSearchParams), nên cần Suspense.
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ReportsPageContent />
    </Suspense>
  );
}
