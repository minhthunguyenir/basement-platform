import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomersPageContent } from "@/components/features/customers/CustomersPageContent";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Khách hàng · Basement" };

export default function CustomersPage() {
  return (
    // Bộ lọc nằm trên URL (useSearchParams), nên cần Suspense.
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <CustomersPageContent />
    </Suspense>
  );
}
