import { Suspense } from "react";
import { LoansView } from "@/components/features/loans/LoansView";
import { MainNav } from "@/components/layout/MainNav";
import { Skeleton } from "@/components/ui/skeleton";

export default function LoansPage() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <MainNav current="/loans" />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <LoansView />
      </Suspense>
    </main>
  );
}
