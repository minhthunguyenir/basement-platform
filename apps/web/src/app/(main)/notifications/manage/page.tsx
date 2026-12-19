import type { Metadata } from "next";
import { AnnouncementManagePageContent } from "@/components/features/announcements/AnnouncementPages";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";

export const metadata: Metadata = { title: "Quản lý thông báo · Basement" };

export default function ManageNotificationsPage() {
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs items={[{ label: "Thông báo", href: "/notifications" }, { label: "Quản lý thông báo" }]} />
      <AnnouncementManagePageContent />
    </div>
  );
}
