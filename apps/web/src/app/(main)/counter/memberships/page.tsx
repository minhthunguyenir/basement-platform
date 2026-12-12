import type { Metadata } from "next";
import { Suspense } from "react";
import { MembershipSalePageContent } from "@/components/features/memberships/MembershipSalePageContent";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Bán gói tháng · Basement" };

export default function CounterMembershipsPage() {
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs items={[{ label: "Check-in / Check-out", href: "/counter" }, { label: "Bán gói tháng" }]} />
      {/* Đọc ?branch= trên URL (useSearchParams), nên cần Suspense. */}
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <MembershipSalePageContent />
      </Suspense>
    </div>
  );
}
