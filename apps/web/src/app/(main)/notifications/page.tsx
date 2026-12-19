import type { Metadata } from "next";
import { Suspense } from "react";
import { AnnouncementFeedPageContent } from "@/components/features/announcements/AnnouncementPages";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Thông báo · Basement" };

export default function NotificationsPage() {
  return (
    // Tab chi nhánh nằm trên URL (?branch=, useSearchParams), nên cần Suspense.
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <AnnouncementFeedPageContent />
    </Suspense>
  );
}
