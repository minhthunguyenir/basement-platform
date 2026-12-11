import type { Metadata } from "next";
import { Suspense } from "react";
import { PosPageContent } from "@/components/features/pos/PosPageContent";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Quầy bán hàng · Basement" };

export default function PosPage() {
  return (
    // Đọc ?branch= trên URL (useSearchParams), nên cần Suspense.
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <PosPageContent />
    </Suspense>
  );
}
