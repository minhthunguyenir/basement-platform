"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { CurrentUser } from "@/types/auth";
import { IDEA_BODY_MAX, IDEA_TITLE_MAX, type IdeaView } from "@/types/ideas";
import { useActiveBranches } from "../branches/useActiveBranches";
import { accessibleStaffBranches, formatIdeaScope } from "./permissions";
import { useCreateIdea, useUpdateIdea } from "./useIdeas";

const CHAIN_VALUE = "chain";

const textareaClass =
  "min-h-36 w-full rounded-[4px] border border-hairline bg-white px-3 py-2 text-base font-normal text-ink placeholder:text-neutral-600/70 focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-concrete";

function Counter({ value, max }: { value: string; max: number }) {
  return (
    <span className={cn("font-mono", value.length > max && "text-signal")}>
      {value.length}/{max}
    </span>
  );
}

/**
 * Modal tạo ý tưởng mới (chọn phạm vi toàn chuỗi hoặc chi nhánh được phân công)
 * hoặc chỉnh sửa tiêu đề / nội dung khi bài còn trạng thái `pending`.
 */
export function IdeaFormDialog({
  user,
  idea,
  onSaved,
  onClose,
}: {
  user: CurrentUser;
  idea?: IdeaView;
  onSaved?: (saved: IdeaView) => void;
  onClose: () => void;
}) {
  const editing = idea !== undefined;
  const branches = useActiveBranches();
  const branchOptions = accessibleStaffBranches(user, branches.data);

  const [title, setTitle] = useState(idea?.title ?? "");
  const [body, setBody] = useState(idea?.body ?? "");
  const [scope, setScope] = useState<string>(CHAIN_VALUE);
  const [formError, setFormError] = useState<string | null>(null);

  const createMutation = useCreateIdea();
  const updateMutation = useUpdateIdea(idea?.id ?? "");
  const pending = createMutation.isPending || updateMutation.isPending;
  const apiError = editing
    ? updateMutation.isError
      ? updateMutation.error.message
      : null
    : createMutation.isError
      ? createMutation.error.message
      : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle) return setFormError("Vui lòng nhập tiêu đề.");
    if (cleanTitle.length > IDEA_TITLE_MAX) return setFormError(`Tiêu đề tối đa ${IDEA_TITLE_MAX} ký tự.`);
    if (!cleanBody) return setFormError("Vui lòng nhập nội dung.");
    if (cleanBody.length > IDEA_BODY_MAX) return setFormError(`Nội dung tối đa ${IDEA_BODY_MAX} ký tự.`);
    setFormError(null);

    if (editing) {
      // Backend dùng updateIdeaSchema.strict(): tuyệt đối chỉ gửi title và body, không gửi branchId hay status.
      updateMutation.mutate(
        { title: cleanTitle, body: cleanBody },
        {
          onSuccess: (saved) => {
            toast.success("Đã cập nhật ý tưởng");
            onSaved?.(saved);
            onClose();
          },
        },
      );
      return;
    }

    createMutation.mutate(
      {
        title: cleanTitle,
        body: cleanBody,
        branchId: scope === CHAIN_VALUE ? null : scope,
      },
      {
        onSuccess: (saved) => {
          toast.success("Đã gửi ý tưởng mới");
          onSaved?.(saved);
          onClose();
        },
      },
    );
  }

  return (
    <Dialog
      title={editing ? "Chỉnh sửa ý tưởng" : "Tạo ý tưởng mới"}
      meta={editing ? formatIdeaScope(idea.branch) : undefined}
      onClose={onClose}
      className="max-w-2xl"
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Tiêu đề" required hint={<Counter value={title} max={IDEA_TITLE_MAX} />}>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={IDEA_TITLE_MAX}
            placeholder="Ví dụ: Thêm ổ cắm ở dãy bàn cạnh cửa sổ"
            disabled={pending}
            autoFocus
          />
        </Field>

        <Field
          label="Nội dung"
          required
          hint={
            <span className="flex flex-wrap justify-between gap-2">
              <span>Mô tả rõ vấn đề hoặc đề xuất cải tiến. Xuống dòng được giữ nguyên.</span>
              <Counter value={body} max={IDEA_BODY_MAX} />
            </span>
          }
        >
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={IDEA_BODY_MAX}
            placeholder="Nêu bối cảnh, tác động và gợi ý thực hiện..."
            disabled={pending}
            className={textareaClass}
          />
        </Field>

        {editing ? (
          <div className="flex flex-col gap-1 text-sm">
            <span className="font-semibold">Phạm vi</span>
            <span className="flex h-11 items-center rounded-[4px] border border-hairline bg-concrete px-3 font-mono text-sm text-ink">
              {formatIdeaScope(idea.branch)}
            </span>
            <span className="text-xs text-neutral-600">Không thể đổi phạm vi sau khi tạo.</span>
          </div>
        ) : (
          <Field label="Phạm vi" required hint="Chọn Toàn chuỗi nếu áp dụng chung cho mọi chi nhánh.">
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              disabled={pending}
              className="h-11 w-full rounded-[4px] border border-hairline bg-white px-3 text-base font-normal text-ink focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-concrete"
            >
              <option value={CHAIN_VALUE}>Toàn chuỗi</option>
              {branchOptions.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  [{branch.code}] {branch.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        <FormError message={formError ?? apiError} />

        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Hủy
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Đang lưu..." : editing ? "Lưu thay đổi" : "Gửi ý tưởng"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
