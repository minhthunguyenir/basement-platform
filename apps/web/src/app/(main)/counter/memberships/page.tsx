import type { Metadata } from "next";
import { Suspense } from "react";
import { MembershipSalePageContent } from "@/components/features/memberships/MembershipSalePageContent";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Bán gói tháng · Basement" };

export default function CounterMembershipsPage() {
  return (
    // Đọc ?branch= trên URL (useSearchParams), nên cần Suspense.
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <MembershipSalePageContent />
    </Suspense>
  );
}
