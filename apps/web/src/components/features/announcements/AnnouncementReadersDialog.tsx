"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import type { AnnouncementReader, ManagedAnnouncement } from "@/types/announcements";
import { formatDateTime } from "../billing/format";
import { announcementKeys } from "./useAnnouncements";

/** Ai đã đọc một bài (mới nhất trước). Chỉ có số người đã đọc, không tính tỉ lệ. */
export function AnnouncementReadersDialog({
  announcement,
  onClose,
}: {
  announcement: ManagedAnnouncement;
  onClose: () => void;
}) {
  const readers = useQuery({
    queryKey: announcementKeys.readers(announcement.id),
    queryFn: () => apiFetch<AnnouncementReader[]>(`/announcements/${announcement.id}/reads`),
  });

  return (
    <Dialog title="Người đã đọc" meta={`${readers.data?.length ?? announcement.readCount} người`} onClose={onClose}>
      <p className="text-sm font-semibold">{announcement.title}</p>
      {!readers.data ? (
        readers.isError ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-sm text-signal">
              {readers.error.message}
            </p>
            <Button onClick={() => void readers.refetch()}>Thử lại</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <p role="status" className="text-sm text-neutral-600">
              Đang kết nối máy chủ Basement...
            </p>
          </div>
        )
      ) : readers.data.length === 0 ? (
        <p className="text-sm text-neutral-600">Chưa có ai đọc.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-hairline border-y border-hairline bg-white">
          {readers.data.map((reader) => (
            <li key={reader.userId} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2">
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-semibold">{reader.fullName ?? reader.memberCode}</span>
                <span className="font-mono text-[11px] text-neutral-600">{reader.memberCode}</span>
              </span>
              <time dateTime={reader.readAt} className="font-mono text-xs text-neutral-600">
                {formatDateTime(reader.readAt)}
              </time>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end">
        <Button variant="outline" onClick={onClose}>
          Đóng
        </Button>
      </div>
    </Dialog>
  );
}
