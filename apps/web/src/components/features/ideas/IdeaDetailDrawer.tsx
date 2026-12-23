"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormError } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { CurrentUser } from "@/types/auth";
import type { IdeaStatus, IdeaView } from "@/types/ideas";
import { formatDateTime } from "../billing/format";
import { IdeaFormDialog } from "./IdeaFormDialog";
import {
  IDEA_STATUSES,
  IDEA_STATUS_BADGE,
  IDEA_STATUS_LABELS,
  canEditIdea,
  canModerateIdea,
  formatIdeaScope,
  formatIdeaUser,
} from "./permissions";
import { useDeleteIdea, useIdeaDetail, useUpdateIdeaStatus } from "./useIdeas";

export function IdeaDetailDrawer({
  user,
  idea,
  includeDeleted,
  onClose,
}: {
  user: CurrentUser;
  idea: IdeaView;
  includeDeleted: boolean;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const detail = useIdeaDetail(idea.id, idea);
  const current = detail.data ?? idea;

  const statusMutation = useUpdateIdeaStatus(current.id);
  const deleteMutation = useDeleteIdea(current.id);

  const editable = canEditIdea(user, current);
  const moderatable = canModerateIdea(user, current);

  useEffect(() => {
    if (editing || confirmDelete) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, confirmDelete, onClose]);

  function handleStatusChange(nextStatus: IdeaStatus) {
    if (nextStatus === current.status) return;
    statusMutation.mutate(
      { status: nextStatus },
      {
        onSuccess: (updated) => {
          toast.success(`Đã chuyển sang "${IDEA_STATUS_LABELS[updated.status]}"`);
        },
        onError: (error) => {
          toast.error(error.message);
        },
      },
    );
  }

  function handleConfirmDelete() {
    deleteMutation.mutate(undefined, {
      onSuccess: () => {
        toast.success("Đã ẩn bài ý tưởng");
        setConfirmDelete(false);
        if (!includeDeleted) {
          onClose();
        }
      },
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40" role="dialog" aria-modal="true" aria-label="Chi tiết ý tưởng">
      <button type="button" aria-label="Đóng chi tiết" className="flex-1 cursor-default" onClick={onClose} />
      <aside className="flex h-full w-full max-w-xl flex-col gap-5 overflow-y-auto border-l border-hairline bg-blueprint p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-hairline pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={IDEA_STATUS_BADGE[current.status]}>{IDEA_STATUS_LABELS[current.status]}</Badge>
            <Badge variant="neutral">{formatIdeaScope(current.branch)}</Badge>
            {current.deletedAt && <Badge variant="signal">Đã ẩn</Badge>}
          </div>
          <Button variant="outline" className="h-9 px-4" onClick={onClose}>
            Đóng
          </Button>
        </div>

        <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
          <h2 className="text-lg font-bold break-words text-ink">{current.title}</h2>
          <p className="text-sm leading-relaxed break-words whitespace-pre-line text-ink">{current.body}</p>
        </div>

        <dl className="grid grid-cols-1 gap-3 border border-hairline bg-white p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-neutral-600">Người tạo</dt>
            <dd className="font-semibold text-ink">
              {formatIdeaUser(current.author)}
              {current.author.memberCode && (
                <span className="ml-1.5 font-mono text-xs font-normal text-neutral-600">
                  ({current.author.memberCode})
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-600">Phạm vi</dt>
            <dd className="font-semibold text-ink">{formatIdeaScope(current.branch)}</dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-600">Ngày tạo</dt>
            <dd className="font-mono text-xs text-ink">{formatDateTime(current.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-600">Cập nhật lần cuối</dt>
            <dd className="font-mono text-xs text-ink">{formatDateTime(current.updatedAt)}</dd>
          </div>

          {current.resolvedAt && (
            <div className="border-t border-hairline pt-3 sm:col-span-2">
              <dt className="text-xs text-neutral-600">Thông tin xử lý</dt>
              <dd className="mt-0.5 text-sm text-ink">
                Đã xử lý bởi <span className="font-semibold">{formatIdeaUser(current.resolvedBy)}</span> lúc{" "}
                <span className="font-mono text-xs">{formatDateTime(current.resolvedAt)}</span>
              </dd>
            </div>
          )}

          {current.deletedAt && (
            <div className="border-t border-hairline pt-3 sm:col-span-2">
              <dt className="text-xs text-signal">Thông tin ẩn bài (xóa mềm)</dt>
              <dd className="mt-0.5 text-sm text-ink">
                Đã ẩn bởi <span className="font-semibold">{formatIdeaUser(current.deletedBy)}</span> lúc{" "}
                <span className="font-mono text-xs">{formatDateTime(current.deletedAt)}</span>
              </dd>
            </div>
          )}
        </dl>

        {detail.isError && (
          <p role="alert" className="text-sm text-signal">
            Không làm mới được chi tiết bài: {detail.error.message}
          </p>
        )}

        {(editable || moderatable) && (
          <div className="flex flex-col gap-4 border border-hairline bg-white p-4">
            {moderatable && (
              <div className="flex flex-col gap-2">
                <label htmlFor="idea-status-select" className="text-sm font-semibold text-ink">
                  Trạng thái duyệt
                </label>
                <select
                  id="idea-status-select"
                  value={current.status}
                  disabled={statusMutation.isPending}
                  onChange={(e) => handleStatusChange(e.target.value as IdeaStatus)}
                  className="h-11 w-full rounded-[4px] border border-hairline bg-white px-3 text-sm font-semibold text-ink focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-concrete"
                >
                  {IDEA_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {IDEA_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
                <FormError message={statusMutation.isError ? statusMutation.error.message : null} />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              {editable ? (
                <Button variant="outline" onClick={() => setEditing(true)}>
                  Chỉnh sửa
                </Button>
              ) : (
                <span />
              )}

              {moderatable && (
                <Button
                  variant="outline"
                  className="text-signal"
                  onClick={() => {
                    deleteMutation.reset();
                    setConfirmDelete(true);
                  }}
                >
                  Ẩn bài
                </Button>
              )}
            </div>
          </div>
        )}
      </aside>

      {editing && (
        <IdeaFormDialog
          user={user}
          idea={current}
          onClose={() => setEditing(false)}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Ẩn bài ý tưởng?"
          message={`“${current.title}” sẽ bị ẩn khỏi danh sách mặc định (xóa mềm). Chỉ quản lý phạm vi tương ứng mới xem lại được khi bật "Hiện bài đã ẩn".`}
          confirmLabel="Ẩn bài"
          pending={deleteMutation.isPending}
          error={deleteMutation.isError ? deleteMutation.error.message : null}
          onConfirm={handleConfirmDelete}
          onClose={() => {
            deleteMutation.reset();
            setConfirmDelete(false);
          }}
        />
      )}
    </div>
  );
}
