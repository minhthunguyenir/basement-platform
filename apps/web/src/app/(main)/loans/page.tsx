import { Suspense } from "react";
import { LoansView } from "@/components/features/loans/LoansView";
import { Skeleton } from "@/components/ui/skeleton";

export default function LoansPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <LoansView />
    </Suspense>
  );
}
