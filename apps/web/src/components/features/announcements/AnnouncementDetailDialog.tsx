"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { Announcement } from "@/types/announcements";
import { AnnouncementBody } from "./AnnouncementBody";
import { AnnouncementMeta } from "./AnnouncementMeta";
import { useMarkRead } from "./useAnnouncements";

/** Xem chi tiết một bài; mở ra là đánh dấu đã đọc (nếu chưa đọc). */
export function AnnouncementDetailDialog({ announcement, onClose }: { announcement: Announcement; onClose: () => void }) {
  const markRead = useMarkRead();
  const { mutate } = markRead;
  const unread = announcement.readAt === null;

  useEffect(() => {
    if (unread) mutate(announcement.id);
  }, [announcement.id, unread, mutate]);

  return (
    <Dialog title={announcement.title} onClose={onClose}>
      <AnnouncementMeta announcement={announcement} />
      <AnnouncementBody body={announcement.body} />
      {markRead.isError && (
        <p role="alert" className="text-sm text-signal">
          Chưa đánh dấu được là đã đọc: {markRead.error.message}
        </p>
      )}
      <div className="flex justify-end">
        <Button variant="outline" onClick={onClose}>
          Đóng
        </Button>
      </div>
    </Dialog>
  );
}
