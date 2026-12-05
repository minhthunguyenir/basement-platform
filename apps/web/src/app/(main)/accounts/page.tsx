import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountsPageContent } from "@/components/features/accounts/AccountsPageContent";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Tài khoản nhân viên · Basement" };

export default function AccountsPage() {
  return (
    <>
      {/* Đọc ?branch= trên URL (useSearchParams), nên cần Suspense. */}
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <AccountsPageContent />
      </Suspense>
    </>
  );
}
