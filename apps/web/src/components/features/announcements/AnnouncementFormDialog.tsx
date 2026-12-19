"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-client";
import { MANAGER_ROLES } from "@/lib/roles";
import { cn } from "@/lib/utils";
import type {
  AnnouncementAudience,
  CreateAnnouncementPayload,
  ManagedAnnouncement,
  UpdateAnnouncementPayload,
} from "@/types/announcements";
import type { CurrentUser } from "@/types/auth";
import { useActiveBranches } from "../branches/useActiveBranches";
import { AUDIENCE_LABELS, BODY_MAX, TITLE_MAX, fromVnInput, scopeLabel, toVnInput } from "./format";
import { announcementKeys } from "./useAnnouncements";

const CHAIN = "chain";
const AUDIENCES: AnnouncementAudience[] = ["all", "customers", "staff"];

/** Chủ chuỗi/quản lý toàn chuỗi soạn được bài toàn chuỗi và mọi chi nhánh; quản lý chi nhánh chỉ chi nhánh mình. */
function scopeOptions(user: CurrentUser, branches: { id: string; code: string; name: string }[]) {
  const managerRoles = user.roles.filter((r) => MANAGER_ROLES.includes(r.role));
  const chain = managerRoles.some((r) => r.branch === null);
  const ids = new Set(managerRoles.flatMap((r) => (r.branch ? [r.branch.id] : [])));
  return [
    ...(chain ? [{ value: CHAIN, label: "Toàn chuỗi (mọi chi nhánh)" }] : []),
    ...branches.filter((b) => chain || ids.has(b.id)).map((b) => ({ value: b.id, label: `[${b.code}] ${b.name}` })),
  ];
}

const textareaClass =
  "min-h-36 w-full rounded-[4px] border border-hairline bg-white px-3 py-2 text-base font-normal text-ink placeholder:text-neutral-600/70 focus:border-ink focus:outline-none";

function Counter({ value, max }: { value: string; max: number }) {
  return (
    <span className={cn("font-mono", value.length > max && "text-signal")}>
      {value.length}/{max}
    </span>
  );
}

/**
 * Soạn mới (không có `announcement`) hoặc sửa một bài. Giờ nhập là giờ Việt Nam.
 * Phạm vi (chi nhánh/toàn chuỗi) chỉ chọn khi soạn mới; sau đó khóa.
 */
export function AnnouncementFormDialog({
  user,
  announcement,
  onClose,
}: {
  user: CurrentUser;
  announcement?: ManagedAnnouncement;
  onClose: () => void;
}) {
  const editing = announcement !== undefined;
  const queryClient = useQueryClient();
  const branches = useActiveBranches();
  const options = scopeOptions(user, branches.data ?? []);

  const [title, setTitle] = useState(announcement?.title ?? "");
  const [body, setBody] = useState(announcement?.body ?? "");
  const [audience, setAudience] = useState<AnnouncementAudience>(announcement?.audience ?? "all");
  const [scope, setScope] = useState<string>("");
  const [scheduled, setScheduled] = useState(announcement?.status === "scheduled");
  const [publishAt, setPublishAt] = useState(announcement ? toVnInput(announcement.publishAt) : "");
  const [hasExpiry, setHasExpiry] = useState(Boolean(announcement?.expiresAt));
  const [expiresAt, setExpiresAt] = useState(announcement?.expiresAt ? toVnInput(announcement.expiresAt) : "");
  const [isPinned, setIsPinned] = useState(announcement?.isPinned ?? false);
  const [formError, setFormError] = useState<string | null>(null);
  const selectedScope = scope || options[0]?.value || "";

  const save = useMutation({
    mutationFn: (payload: CreateAnnouncementPayload | UpdateAnnouncementPayload) =>
      editing
        ? apiFetch<ManagedAnnouncement>(`/announcements/${announcement.id}`, { method: "PATCH", body: payload })
        : apiFetch<ManagedAnnouncement>("/announcements", { method: "POST", body: payload }),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: announcementKeys.all });
      toast.success(
        editing ? "Đã lưu thông báo" : saved.status === "scheduled" ? "Đã lên lịch thông báo" : "Đã đăng thông báo",
      );
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle) return setFormError("Nhập tiêu đề.");
    if (cleanTitle.length > TITLE_MAX) return setFormError(`Tiêu đề tối đa ${TITLE_MAX} ký tự.`);
    if (!cleanBody) return setFormError("Nhập nội dung.");
    if (cleanBody.length > BODY_MAX) return setFormError(`Nội dung tối đa ${BODY_MAX} ký tự.`);
    if (!editing && !selectedScope) return setFormError("Bạn không quản lý chi nhánh nào để đăng thông báo.");

    // Khi sửa, giờ đăng luôn hiện trong ô; khi soạn mới, chỉ gửi nếu chọn "Lên lịch".
    const publishIso = editing || scheduled ? fromVnInput(publishAt) : null;
    if ((editing || scheduled) && !publishIso) return setFormError("Nhập thời điểm đăng.");
    if (!editing && scheduled && publishIso && Date.parse(publishIso) <= Date.now()) {
      return setFormError("Thời điểm lên lịch phải ở tương lai.");
    }
    const expiresIso = hasExpiry ? fromVnInput(expiresAt) : null;
    if (hasExpiry && !expiresIso) return setFormError("Nhập thời điểm hết hạn.");
    const effectivePublish = publishIso ? Date.parse(publishIso) : Date.now();
    if (expiresIso && Date.parse(expiresIso) <= effectivePublish) {
      return setFormError("Thời điểm hết hạn phải sau thời điểm đăng.");
    }
    setFormError(null);

    if (editing) {
      const payload: UpdateAnnouncementPayload = { title: cleanTitle, body: cleanBody, audience, isPinned };
      // Chỉ gửi giờ khi đổi, để không làm lệch giây của giờ đã lưu.
      if (publishAt !== toVnInput(announcement.publishAt)) payload.publishAt = publishIso ?? undefined;
      const originalExpiry = announcement.expiresAt ? toVnInput(announcement.expiresAt) : "";
      if ((hasExpiry ? expiresAt : "") !== originalExpiry) payload.expiresAt = expiresIso;
      return save.mutate(payload);
    }
    save.mutate({
      title: cleanTitle,
      body: cleanBody,
      audience,
      branchId: selectedScope === CHAIN ? null : selectedScope,
      ...(publishIso ? { publishAt: publishIso } : {}),
      ...(expiresIso ? { expiresAt: expiresIso } : {}),
      isPinned,
    });
  }

  return (
    <Dialog
      title={editing ? "Sửa thông báo" : "Soạn thông báo"}
      meta={editing ? scopeLabel(announcement.branch) : undefined}
      onClose={onClose}
      className="max-w-2xl"
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Tiêu đề" required hint={<Counter value={title} max={TITLE_MAX} />}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={TITLE_MAX} autoFocus />
        </Field>
        <Field
          label="Nội dung"
          required
          hint={
            <span className="flex flex-wrap justify-between gap-2">
              <span>Văn bản thuần. Xuống dòng được giữ nguyên; liên kết http(s):// tự bấm được.</span>
              <Counter value={body} max={BODY_MAX} />
            </span>
          }
        >
          <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={BODY_MAX} className={textareaClass} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="flex flex-col gap-1.5 text-sm">
            <legend className="mb-1 font-semibold">Gửi cho</legend>
            <div className="flex flex-wrap gap-1.5">
              {AUDIENCES.map((value) => (
                <label
                  key={value}
                  className={cn(
                    "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-signal",
                    audience === value ? "border-ink bg-ink text-white" : "border-hairline bg-white text-neutral-600",
                  )}
                >
                  <input
                    type="radio"
                    name="audience"
                    value={value}
                    checked={audience === value}
                    onChange={() => setAudience(value)}
                    className="sr-only"
                  />
                  {AUDIENCE_LABELS[value]}
                </label>
              ))}
            </div>
          </fieldset>

          {editing ? (
            <div className="flex flex-col gap-1 text-sm">
              <span className="font-semibold">Phạm vi</span>
              <span className="flex h-11 items-center rounded-[4px] border border-hairline bg-concrete px-3 font-mono text-sm">
                {announcement.branch ? `[${announcement.branch.code}] ${announcement.branch.name}` : "Toàn chuỗi"}
              </span>
              <span className="text-xs text-neutral-600">Không đổi được sau khi tạo.</span>
            </div>
          ) : (
            <Field label="Phạm vi" required hint="Không đổi được sau khi tạo.">
              <select
                value={selectedScope}
                onChange={(e) => setScope(e.target.value)}
                disabled={!branches.data}
                className="h-11 w-full rounded-[4px] border border-hairline bg-white px-3 text-base font-normal focus:border-ink focus:outline-none disabled:bg-concrete"
              >
                {!branches.data && <option value="">Đang tải chi nhánh...</option>}
                {options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2 text-sm">
            {editing ? (
              <span className="font-semibold">Thời điểm đăng (giờ Việt Nam)</span>
            ) : (
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={scheduled}
                  onChange={(e) => setScheduled(e.target.checked)}
                  className="size-4 accent-ink"
                />
                Lên lịch đăng sau (giờ Việt Nam)
              </label>
            )}
            {(editing || scheduled) && (
              <Input
                type="datetime-local"
                aria-label="Thời điểm đăng"
                value={publishAt}
                onChange={(e) => setPublishAt(e.target.value)}
              />
            )}
            {!editing && !scheduled && <span className="text-xs text-neutral-600">Đăng ngay khi bấm lưu.</span>}
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={hasExpiry}
                onChange={(e) => setHasExpiry(e.target.checked)}
                className="size-4 accent-ink"
              />
              Tự ẩn khi hết hạn (giờ Việt Nam)
            </label>
            {hasExpiry ? (
              <Input
                type="datetime-local"
                aria-label="Thời điểm hết hạn"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            ) : (
              <span className="text-xs text-neutral-600">Không hết hạn.</span>
            )}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={isPinned}
            onChange={(e) => setIsPinned(e.target.checked)}
            className="size-4 accent-ink"
          />
          Ghim lên đầu bảng tin
        </label>

        <FormError message={formError ?? (save.isError ? save.error.message : null)} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Hủy
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Đang lưu..." : editing ? "Lưu" : scheduled ? "Lên lịch" : "Đăng"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
