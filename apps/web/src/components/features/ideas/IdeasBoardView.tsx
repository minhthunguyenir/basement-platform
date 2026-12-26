"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { CurrentUser } from "@/types/auth";
import type { IdeaStatus, IdeaView } from "@/types/ideas";
import { formatDate } from "../billing/format";
import { useActiveBranches } from "../branches/useActiveBranches";
import { IdeaDetailDrawer } from "./IdeaDetailDrawer";
import { IdeaFormDialog } from "./IdeaFormDialog";
import {
  IDEA_STATUSES,
  IDEA_STATUS_COLUMN_ACCENT,
  IDEA_STATUS_LABELS,
  accessibleStaffBranches,
  canViewDeletedIdeas,
  formatIdeaScopeShort,
  formatIdeaUser,
} from "./permissions";
import { useIdeasBoard } from "./useIdeas";

const FILTER_ALL = "all";
const FILTER_CHAIN = "chain";

/**
 * Phân hệ I — Bảng ý tưởng nhân viên 4 trạng thái (pending / reviewing / resolved / rejected).
 */
export function IdeasBoardView({ user }: { user: CurrentUser }) {
  const [branchFilter, setBranchFilter] = useState<string>(FILTER_ALL);
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [creating, setCreating] = useState(false);
  const [selectedIdea, setSelectedIdea] = useState<IdeaView | null>(null);

  const branches = useActiveBranches();
  const branchOptions = accessibleStaffBranches(user, branches.data);
  const showDeletedToggle = canViewDeletedIdeas(user);

  const queryBranchId = branchFilter === FILTER_ALL ? undefined : branchFilter;
  const effectiveIncludeDeleted = showDeletedToggle && includeDeleted;

  const board = useIdeasBoard({
    branchId: queryBranchId,
    includeDeleted: effectiveIncludeDeleted,
  });

  const items = useMemo(() => {
    const seen = new Set<string>();
    const list: IdeaView[] = [];
    for (const page of board.data?.pages ?? []) {
      for (const item of page.items) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          list.push(item);
        }
      }
    }
    return list;
  }, [board.data]);

  const total = board.data?.pages[0]?.total ?? 0;

  const byStatus = useMemo(() => {
    const grouped: Record<IdeaStatus, IdeaView[]> = {
      pending: [],
      reviewing: [],
      resolved: [],
      rejected: [],
    };
    for (const item of items) {
      grouped[item.status].push(item);
    }
    return grouped;
  }, [items]);

  // Đồng bộ thẻ đang mở trong drawer với dữ liệu mới nhất trên bảng (nếu có).
  const activeDrawerIdea = useMemo(() => {
    if (!selectedIdea) return null;
    return items.find((item) => item.id === selectedIdea.id) ?? selectedIdea;
  }, [items, selectedIdea]);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-2xl font-bold">
            Bảng ý tưởng
            <InfoTooltip label="Giải thích trang" className="ml-2 -translate-y-0.5">
              Đề xuất cải tiến vận hành cho toàn chuỗi hoặc từng chi nhánh. Nhấn vào từng thẻ để xem chi tiết hoặc xử lý.
            </InfoTooltip>
          </h1>
        </div>
        <Button className="self-start md:self-auto" onClick={() => setCreating(true)}>
          + Tạo ý tưởng
        </Button>
      </div>

      {/* Thanh lọc trên cùng */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-hairline bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-ink">
            <span>Chi nhánh</span>
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="h-10 rounded-[4px] border border-hairline bg-white px-3 text-sm font-normal text-ink focus:border-ink focus:outline-none"
            >
              <option value={FILTER_ALL}>Tất cả</option>
              <option value={FILTER_CHAIN}>Toàn chuỗi</option>
              {branchOptions.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  [{branch.code}] {branch.name}
                </option>
              ))}
            </select>
          </label>

          {showDeletedToggle && (
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink select-none">
              <input
                type="checkbox"
                checked={includeDeleted}
                onChange={(e) => setIncludeDeleted(e.target.checked)}
                className="size-4 accent-ink"
              />
              Hiện bài đã ẩn
            </label>
          )}
        </div>

        {board.data && (
          <p className="font-mono text-xs text-neutral-600">
            Hiển thị {items.length} / {total} ý tưởng
          </p>
        )}
      </div>

      {/* Nội dung bảng 4 cột */}
      {board.isPending ? (
        <div className="overflow-x-auto pb-2">
          <div className="grid min-w-[960px] grid-cols-4 gap-4 lg:min-w-0">
            {IDEA_STATUSES.map((status) => (
              <div
                key={status}
                className={cn(
                  "flex flex-col gap-3 border border-hairline border-t-2 bg-white p-3.5",
                  IDEA_STATUS_COLUMN_ACCENT[status],
                )}
              >
                <div className="flex items-center justify-between border-b border-hairline pb-2">
                  <span className="text-sm font-bold">{IDEA_STATUS_LABELS[status]}</span>
                  <Skeleton className="h-5 w-7 rounded-full" />
                </div>
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-28 w-full" />
              </div>
            ))}
          </div>
        </div>
      ) : board.isError ? (
        <div className="flex flex-col items-start gap-3 border border-hairline bg-white p-6">
          <p role="alert" className="text-sm text-signal">
            {board.error.message}
          </p>
          <Button onClick={() => void board.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto pb-2">
            <div className="grid min-w-[960px] grid-cols-4 gap-4 lg:min-w-0">
              {IDEA_STATUSES.map((status) => {
                const cards = byStatus[status];
                return (
                  <div
                    key={status}
                    className={cn(
                      "flex min-h-64 flex-col gap-3 border border-hairline border-t-2 bg-white p-3.5",
                      IDEA_STATUS_COLUMN_ACCENT[status],
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-hairline pb-2.5">
                      <h2 className="text-sm font-bold text-ink">{IDEA_STATUS_LABELS[status]}</h2>
                      <span className="rounded-full border border-hairline bg-concrete px-2 py-0.5 font-mono text-xs font-semibold text-neutral-600">
                        {cards.length}
                      </span>
                    </div>

                    {cards.length === 0 ? (
                      <p className="py-8 text-center text-xs text-neutral-600">Chưa có ý tưởng nào.</p>
                    ) : (
                      <ul className="flex flex-col gap-2.5">
                        {cards.map((idea) => (
                          <li key={idea.id}>
                            <button
                              type="button"
                              onClick={() => setSelectedIdea(idea)}
                              className={cn(
                                "flex w-full flex-col gap-2 rounded-[4px] border border-hairline bg-blueprint p-3 text-left transition-colors",
                                "hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
                                idea.deletedAt && "border-dashed opacity-75",
                              )}
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant="neutral" className="px-2 py-0 text-[11px]">
                                  {formatIdeaScopeShort(idea.branch)}
                                </Badge>
                                {idea.deletedAt && (
                                  <Badge variant="signal" className="px-2 py-0 text-[11px]">
                                    Đã ẩn
                                  </Badge>
                                )}
                              </div>
                              <p className="text-sm font-bold break-words text-ink">{idea.title}</p>
                              <p className="line-clamp-3 text-xs leading-relaxed break-words text-neutral-600">
                                {idea.body}
                              </p>
                              <div className="mt-1 flex items-center justify-between gap-2 border-t border-hairline pt-2 text-[11px] text-neutral-600">
                                <span className="truncate">{formatIdeaUser(idea.author)}</span>
                                <span className="shrink-0 font-mono">{formatDate(idea.createdAt)}</span>
                              </div>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {board.hasNextPage && (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-hairline bg-white px-4 py-3 text-sm">
              <p className="text-neutral-600">
                Đang hiển thị <span className="font-mono font-semibold text-ink">{items.length}</span> trên tổng{" "}
                <span className="font-mono font-semibold text-ink">{total}</span> ý tưởng.
              </p>
              <Button
                variant="outline"
                className="h-9 px-4"
                disabled={board.isFetchingNextPage}
                onClick={() => void board.fetchNextPage()}
              >
                {board.isFetchingNextPage ? "Đang tải thêm..." : "Tải thêm ý tưởng"}
              </Button>
            </div>
          )}
        </>
      )}

      {creating && <IdeaFormDialog user={user} onClose={() => setCreating(false)} />}

      {activeDrawerIdea && (
        <IdeaDetailDrawer
          user={user}
          idea={activeDrawerIdea}
          includeDeleted={effectiveIncludeDeleted}
          onClose={() => setSelectedIdea(null)}
        />
      )}
    </section>
  );
}
