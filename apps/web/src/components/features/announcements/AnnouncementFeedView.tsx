"use client";

import Link from "next/link";
import { useState } from "react";
import { BranchFolderTabs, useSelectedBranchCode } from "@/components/layout/BranchFolderTabs";
import { Button } from "@/components/ui/button";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { hasAnyRole, MANAGER_ROLES, STAFF_ROLES } from "@/lib/roles";
import { cn } from "@/lib/utils";
import type { Announcement } from "@/types/announcements";
import type { CurrentUser } from "@/types/auth";
import { useActiveBranches } from "../branches/useActiveBranches";
import { Pagination } from "../customers/Pagination";
import { AnnouncementDetailDialog } from "./AnnouncementDetailDialog";
import { AnnouncementMeta } from "./AnnouncementMeta";
import { useAnnouncementFeed, useMarkAllRead } from "./useAnnouncements";

const PAGE_SIZE = 20;

/**
 * Chi nhánh hiện trên tab lọc: khách thấy bài khách của mọi chi nhánh nên có mọi tab; nhân viên chỉ chi nhánh mình
 * (vai trò toàn chuỗi thì mọi chi nhánh). Chỉ là bộ lọc giao diện.
 */
function filterBranchesFor(user: CurrentUser, branches: { id: string; code: string; name: string }[]) {
  const staffRoles = user.roles.filter((r) => STAFF_ROLES.includes(r.role));
  if (staffRoles.length === 0 || staffRoles.some((r) => r.branch === null)) return branches;
  const ids = new Set(staffRoles.flatMap((r) => (r.branch ? [r.branch.id] : [])));
  return branches.filter((b) => ids.has(b.id));
}

/**
 * Bảng tin thông báo của người đang đăng nhập (khách và nhân viên dùng chung; nội dung do API/RLS quyết định).
 * Bài ghim lên đầu, rồi mới đăng trước. Tab chi nhánh (`?branch=`) lọc bài của chi nhánh đó + bài toàn chuỗi.
 * Dùng useSearchParams (qua BranchFolderTabs): trang phải bọc trong <Suspense>.
 */
export function AnnouncementFeedView({ user }: { user: CurrentUser }) {
  const selectedCode = useSelectedBranchCode();
  const branches = useActiveBranches();
  const tabs = filterBranchesFor(user, branches.data ?? []);
  const selectedBranch = selectedCode ? tabs.find((b) => b.code === selectedCode) : undefined;
  const [pageState, setPageState] = useState({ code: selectedCode, page: 1 });
  // Đổi tab chi nhánh thì về trang 1.
  const page = pageState.code === selectedCode ? pageState.page : 1;
  const [selected, setSelected] = useState<Announcement | null>(null);
  const markAll = useMarkAllRead();

  const unknownBranch = Boolean(selectedCode && branches.data && !selectedBranch);
  const feed = useAnnouncementFeed({ branchId: selectedBranch?.id ?? null, page, pageSize: PAGE_SIZE });
  const data = feed.data;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-2xl font-bold">
            Thông báo
            <InfoTooltip label="Giải thích trang" className="ml-2 -translate-y-0.5">
              Bấm vào một thông báo để xem đầy đủ và đánh dấu đã đọc. Danh sách tự cập nhật mỗi phút.
            </InfoTooltip>
          </h1>
        </div>
        <div className="flex flex-wrap gap-2 self-start md:self-auto">
          {hasAnyRole(user, MANAGER_ROLES) && (
            <Link
              href="/notifications/manage"
              className="inline-flex h-11 items-center rounded-full border border-hairline bg-white px-5 text-sm font-semibold hover:bg-concrete focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
            >
              Soạn thông báo
            </Link>
          )}
          <Button
            variant="outline"
            onClick={() => markAll.mutate()}
            disabled={markAll.isPending || !data || data.unreadCount === 0}
          >
            Đánh dấu tất cả đã đọc
          </Button>
        </div>
      </div>
      {markAll.isError && (
        <p role="alert" className="text-sm text-signal">
          {markAll.error.message}
        </p>
      )}

      <div className="flex flex-col">
        {tabs.length > 1 && (
          <BranchFolderTabs allLabel="Tất cả" branches={tabs.map((b) => ({ code: b.code, name: b.name }))} />
        )}
        <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
          {data && (
            <p className="font-mono text-xs text-neutral-600">
              {data.unreadCount > 0 ? `${data.unreadCount} chưa đọc` : "Đã đọc hết"}
            </p>
          )}

          {unknownBranch ? (
            <p role="alert" className="text-sm text-signal">
              Không có chi nhánh <span className="font-mono">{selectedCode}</span> trong danh sách bạn xem được.
            </p>
          ) : !data ? (
            feed.isError ? (
              <div className="flex flex-col items-start gap-3">
                <p role="alert" className="text-sm text-signal">
                  {feed.error.message}
                </p>
                <Button onClick={() => void feed.refetch()}>Thử lại</Button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
                <p role="status" className="text-sm text-neutral-600">
                  Đang kết nối máy chủ Basement...
                </p>
              </div>
            )
          ) : data.items.length === 0 ? (
            <p className="text-sm text-neutral-600">Chưa có thông báo nào.</p>
          ) : (
            <div className={cn("flex flex-col gap-4", feed.isPlaceholderData && "opacity-60")}>
              <ul className="flex flex-col divide-y divide-hairline border-y border-hairline">
                {data.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(item)}
                      className={cn(
                        "flex w-full flex-col gap-2 border-l-2 px-3 py-4 text-left transition-colors hover:bg-concrete sm:px-4",
                        "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-signal",
                        item.readAt ? "border-transparent" : "border-signal",
                      )}
                    >
                      <AnnouncementMeta announcement={item} />
                      <span className={cn("text-base", item.readAt ? "font-semibold text-neutral-600" : "font-bold")}>
                        {item.title}
                        {!item.readAt && <span className="sr-only"> (chưa đọc)</span>}
                      </span>
                      {/* Xem trước: chữ thuần (không có liên kết, vì đang nằm trong nút). */}
                      <span className="line-clamp-3 text-sm break-words whitespace-pre-line text-neutral-600">
                        {item.body}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <Pagination
                page={data.page}
                pageSize={data.pageSize}
                total={data.total}
                disabled={feed.isFetching}
                onChange={(next) => setPageState({ code: selectedCode, page: next })}
              />
            </div>
          )}
        </div>
      </div>

      {selected && <AnnouncementDetailDialog announcement={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}
