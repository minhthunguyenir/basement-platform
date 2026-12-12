import type { Metadata } from "next";
import { CounterCustomerPageContent } from "@/components/features/accounts/CounterCustomerPageContent";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";

export const metadata: Metadata = { title: "Tạo tài khoản khách · Basement" };

export default function CounterCustomersPage() {
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs items={[{ label: "Check-in / Check-out", href: "/counter" }, { label: "Tạo tài khoản khách" }]} />
      <CounterCustomerPageContent />
    </div>
  );
}
