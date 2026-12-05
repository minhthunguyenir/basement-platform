import type { Metadata } from "next";
import { CounterCustomerPageContent } from "@/components/features/accounts/CounterCustomerPageContent";

export const metadata: Metadata = { title: "Tạo tài khoản khách · Basement" };

export default function CounterCustomersPage() {
  return <CounterCustomerPageContent />;
}
