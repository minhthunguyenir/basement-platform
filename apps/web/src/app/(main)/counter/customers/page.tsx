import type { Metadata } from "next";
import { Suspense } from "react";
import { CounterCustomerPageContent } from "@/components/features/accounts/CounterCustomerPageContent";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Tạo tài khoản khách · Basement" };

export default function CounterCustomersPage() {
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs items={[{ label: "Check-in / Check-out", href: "/counter" }, { label: "Tạo tài khoản khách" }]} />
      {/* Đọc ?lookup= trên URL (useSearchParams), nên cần Suspense. */}
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <CounterCustomerPageContent />
      </Suspense>
    </div>
  );
}
