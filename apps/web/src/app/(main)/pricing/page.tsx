import type { Metadata } from "next";
import { Suspense } from "react";
import { PricingPageContent } from "@/components/features/pricing/PricingPageContent";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Bảng giá · Basement" };

export default function PricingPage() {
  return (
    // Đọc ?branch= trên URL (useSearchParams), nên cần Suspense.
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <PricingPageContent />
    </Suspense>
  );
}
