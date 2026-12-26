"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { AnnouncementStatus, ManagedAnnouncement } from "@/types/announcements";
import type { CurrentUser } from "@/types/auth";
import type { Page } from "@/types/accounts";
import { formatDateTime } from "../billing/format";
import { Pagination } from "../customers/Pagination";
import { AnnouncementBody } from "./AnnouncementBody";
import { AnnouncementFormDialog } from "./AnnouncementFormDialog";
import { AnnouncementMeta } from "./AnnouncementMeta";
import { AnnouncementReadersDialog } from "./AnnouncementReadersDialog";
import { STATUS_LABELS } from "./format";
import { announcementKeys } from "./useAnnouncements";

const STATUSES: AnnouncementStatus[] = ["active", "scheduled", "expired", "deleted"];
const PAGE_SIZE = 20;

const STATUS_BADGE: Record<AnnouncementStatus, "available" | "ink" | "neutral" | "signal"> = {
  active: "available",
  scheduled: "ink",
  expired: "neutral",
  deleted: "signal",
};

type Open =
  | { kind: "create" }
  | { kind: "edit"; item: ManagedAnnouncement }
  | { kind: "readers"; item: ManagedAnnouncement }
  | { kind: "delete"; item: ManagedAnnouncement }
  | null;

/**
 * Trang quản lý thông báo (chủ chuỗi, quản lý chi nhánh): soạn, sửa, ghim, xóa mềm, xem ai đã đọc.
 * Quản lý chi nhánh chỉ thấy bài của chi nhánh mình; bài toàn chuỗi do vai trò toàn chuỗi quản lý.
 */
export function AnnouncementManageView({ user }: { user: CurrentUser }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AnnouncementStatus>("active");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Open>(null);

  const list = useQuery({
    queryKey: announcementKeys.manage({ status, page }),
    queryFn: () =>
      apiFetch<Page<ManagedAnnouncement>>(`/announcements/manage?status=${status}&page=${page}&pageSize=${PAGE_SIZE}`),
    placeholderData: keepPreviousData,
  });

  const togglePin = useMutation({
    mutationFn: (item: ManagedAnnouncement) =>
      apiFetch<ManagedAnnouncement>(`/announcements/${item.id}`, { method: "PATCH", body: { isPinned: !item.isPinned } }),
    onSuccess: (saved) => toast.success(saved.isPinned ? "Đã ghim thông báo" : "Đã bỏ ghim"),
    onError: (error) => toast.error(error.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: announcementKeys.all }),
  });

  const remove = useMutation({
    mutationFn: (item: ManagedAnnouncement) => apiFetch<void>(`/announcements/${item.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Đã xóa thông báo");
      setOpen(null);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: announcementKeys.all }),
  });

  const data = list.data;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-2xl font-bold">
            Quản lý thông báo
            <InfoTooltip label="Giải thích trang" className="ml-2 -translate-y-0.5">
              Bài lên lịch tự hiện khi tới giờ đăng; bài hết hạn tự ẩn. Xóa là ẩn vĩnh viễn với người đọc.
            </InfoTooltip>
          </h1>
        </div>
        <Button className="self-start md:self-auto" onClick={() => setOpen({ kind: "create" })}>
          Soạn thông báo
        </Button>
      </div>

      <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
        <div role="group" aria-label="Trạng thái" className="flex flex-wrap items-center gap-1.5">
          {STATUSES.map((value) => {
            const active = value === status;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setStatus(value);
                  setPage(1);
                }}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
                  active ? "border-ink bg-ink text-white" : "border-hairline bg-white text-neutral-600 hover:text-ink",
                )}
              >
                {STATUS_LABELS[value]}
              </button>
            );
          })}
        </div>

        {!data ? (
          list.isError ? (
            <div className="flex flex-col items-start gap-3">
              <p role="alert" className="text-sm text-signal">
                {list.error.message}
              </p>
              <Button onClick={() => void list.refetch()}>Thử lại</Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
              <p role="status" className="text-sm text-neutral-600">
                Đang kết nối máy chủ Basement...
              </p>
            </div>
          )
        ) : data.items.length === 0 ? (
          <p className="text-sm text-neutral-600">Không có thông báo nào ở mục “{STATUS_LABELS[status]}”.</p>
        ) : (
          <div className={cn("flex flex-col gap-4", list.isPlaceholderData && "opacity-60")}>
            <ul className="flex flex-col divide-y divide-hairline border-y border-hairline">
              {data.items.map((item) => (
                <li key={item.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={STATUS_BADGE[item.status]}>{STATUS_LABELS[item.status]}</Badge>
                      <AnnouncementMeta announcement={item} showAudience />
                    </div>
                    <p className="text-base font-bold break-words">{item.title}</p>
                    <AnnouncementBody body={item.body} className="line-clamp-3 text-neutral-600" />
                    <p className="text-xs text-neutral-600">
                      {item.createdBy.fullName ?? "—"} · sửa lần cuối lúc: {" "}
                      <span className="font-mono">{formatDateTime(item.updatedAt)}</span>
                      {item.deletedAt && (
                        <>
                          {" "}
                          · xóa lúc <span className="font-mono">{formatDateTime(item.deletedAt)}</span>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5 sm:gap-2 lg:justify-end">
                    <Button
                      variant="outline"
                      className="h-9 px-3 sm:px-4"
                      onClick={() => setOpen({ kind: "readers", item })}
                      aria-label={`Xem ai đã đọc: ${item.title}`}
                    >
                      Đã đọc: <span className="font-mono">{item.readCount}</span>
                    </Button>
                    {item.status !== "deleted" && (
                      <>
                        <Button
                          variant="outline"
                          className="h-9 px-3 sm:px-4"
                          disabled={togglePin.isPending}
                          onClick={() => togglePin.mutate(item)}
                        >
                          {item.isPinned ? "Bỏ ghim" : "Ghim"}
                        </Button>
                        <Button variant="outline" className="h-9 px-3 sm:px-4" onClick={() => setOpen({ kind: "edit", item })}>
                          Sửa
                        </Button>
                        <Button
                          variant="outline"
                          className="h-9 px-3 sm:px-4 text-signal"
                          onClick={() => setOpen({ kind: "delete", item })}
                        >
                          Xóa
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              disabled={list.isFetching}
              onChange={setPage}
            />
          </div>
        )}
      </div>

      {open?.kind === "create" && <AnnouncementFormDialog user={user} onClose={() => setOpen(null)} />}
      {open?.kind === "edit" && (
        <AnnouncementFormDialog user={user} announcement={open.item} onClose={() => setOpen(null)} />
      )}
      {open?.kind === "readers" && <AnnouncementReadersDialog announcement={open.item} onClose={() => setOpen(null)} />}
      {open?.kind === "delete" && (
        <ConfirmDialog
          title="Xóa thông báo?"
          message={`“${open.item.title}” sẽ ẩn với mọi người đọc và không khôi phục được. Số liệu đã đọc vẫn giữ.`}
          confirmLabel="Xóa"
          pending={remove.isPending}
          error={remove.isError ? remove.error.message : null}
          onConfirm={() => remove.mutate(open.item)}
          onClose={() => {
            remove.reset();
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}
