"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthToken } from "@/lib/auth-token";
import { cn } from "@/lib/utils";
import type { Announcement } from "@/types/announcements";
import { formatDateTime } from "../billing/format";
import { AnnouncementDetailDialog } from "./AnnouncementDetailDialog";
import { scopeLabel } from "./format";
import { useAnnouncementFeed, useMarkAllRead } from "./useAnnouncements";

const subscribeNothing = () => () => {};
const PREVIEW_SIZE = 5;

/**
 * Chuông thông báo ở thanh trên (chỉ khi đã đăng nhập): số bài chưa đọc, bấm mở 5 bài mới nhất (ghim trước).
 * Mobile: bảng thả xuống trải gần hết chiều ngang màn hình (chuông không nằm sát mép phải vì còn UserMenu).
 * Bấm một bài để xem chi tiết (đánh dấu đã đọc). Số liệu tự làm mới mỗi 60 giây và khi quay lại tab.
 */
export function NotificationBell() {
  const hydrated = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  const token = useAuthToken();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Announcement | null>(null);
  const panelId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const feed = useAnnouncementFeed({ branchId: null, page: 1, pageSize: PREVIEW_SIZE });
  const markAll = useMarkAllRead();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!hydrated) return <Skeleton className="size-10 rounded-full" />;
  if (!token) return null;

  const unread = feed.data?.unreadCount ?? 0;
  const label = unread > 0 ? `Thông báo, ${unread} chưa đọc` : "Thông báo";

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={panelId}
        className="relative inline-flex size-10 items-center justify-center rounded-full border border-hairline bg-white transition-colors hover:bg-concrete focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      >
        <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path
            d="M10 2.75a5 5 0 0 0-5 5v2.6c0 .6-.2 1.2-.6 1.7L3.25 13.5h13.5l-1.15-1.45a2.75 2.75 0 0 1-.6-1.7v-2.6a5 5 0 0 0-5-5Z"
            strokeLinejoin="round"
          />
          <path d="M8 16a2 2 0 0 0 4 0" strokeLinecap="round" />
        </svg>
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-signal px-1 font-mono text-[11px] font-semibold text-white"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          className="fixed inset-x-2 top-14 z-40 flex flex-col border border-hairline bg-white shadow-[0_2px_8px_rgb(20_20_20/0.08)] sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-96"
        >
          <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3">
            <p className="text-sm font-bold">Thông báo</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markAll.mutate()}
                disabled={markAll.isPending}
                className="rounded-[4px] text-xs font-semibold text-neutral-600 hover:text-ink focus-visible:outline-2 focus-visible:outline-signal disabled:opacity-60"
              >
                Đánh dấu tất cả đã đọc
              </button>
            )}
          </div>

          {!feed.data ? (
            feed.isError ? (
              <div className="flex flex-col items-start gap-2 p-4">
                <p role="alert" className="text-sm text-signal">
                  {feed.error.message}
                </p>
                <button
                  type="button"
                  onClick={() => void feed.refetch()}
                  className="text-sm font-semibold underline underline-offset-2"
                >
                  Thử lại
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2 p-4">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <p role="status" className="text-sm text-neutral-600">
                  Đang kết nối máy chủ Basement...
                </p>
              </div>
            )
          ) : feed.data.items.length === 0 ? (
            <p className="p-4 text-sm text-neutral-600">Chưa có thông báo nào.</p>
          ) : (
            <ul className="max-h-[60vh] divide-y divide-hairline overflow-y-auto">
              {feed.data.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(item);
                      setOpen(false);
                    }}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-concrete focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-signal"
                  >
                    <span
                      aria-hidden
                      className={cn("mt-1.5 size-2 shrink-0 rounded-full", item.readAt ? "bg-transparent" : "bg-signal")}
                    />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className={cn("line-clamp-2 text-sm", item.readAt ? "text-neutral-600" : "font-semibold")}>
                        {item.isPinned && <span className="text-signal">Ghim · </span>}
                        {item.title}
                        {!item.readAt && <span className="sr-only"> (chưa đọc)</span>}
                      </span>
                      <span className="font-mono text-[11px] text-neutral-600">
                        {scopeLabel(item.branch)} · {formatDateTime(item.publishAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="border-t border-hairline px-4 py-3 text-center text-sm font-semibold hover:bg-concrete focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-signal"
          >
            Xem tất cả thông báo
          </Link>
        </div>
      )}

      {selected && <AnnouncementDetailDialog announcement={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
