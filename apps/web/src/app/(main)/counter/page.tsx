import type { Metadata } from "next";
import { Suspense } from "react";
import { CounterPageContent } from "@/components/features/counter/CounterPageContent";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Check-in / Check-out · Basement" };

export default function CounterPage() {
  return (
    // Đọc ?branch= trên URL (useSearchParams), nên cần Suspense.
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <CounterPageContent />
    </Suspense>
  );
}
