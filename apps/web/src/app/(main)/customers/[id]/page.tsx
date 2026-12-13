import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomerDetailPageContent } from "@/components/features/customers/CustomerDetailPageContent";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Hồ sơ khách hàng · Basement" };

// Route động đầu tiên của app: `id` chỉ biết lúc chạy, mà AppShell (layout chung) gọi usePathname() ngoài Suspense,
// nên không prerender được khung tĩnh. Cho route này render lúc có request; dữ liệu vẫn tải ở client.
export const instant = false;

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    // Không có generateStaticParams nên `id` là dữ liệu lúc chạy: đọc trong Suspense (cacheComponents).
    // Trang con còn đọc ?branch= (useSearchParams).
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      {params.then(({ id }) => (
        <CustomerDetailPageContent customerId={id} />
      ))}
    </Suspense>
  );
}
