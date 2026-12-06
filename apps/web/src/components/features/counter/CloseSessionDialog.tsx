"use client";

import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import type { ClosedSeatSession, SeatSession } from "@/types/seat-sessions";
import { formatDateTime } from "../billing/format";

export type CloseKind = "manual" | "void";

/** Giờ hiện tại dạng giá trị của <input type="datetime-local"> (giờ của máy, ở quầy là giờ Việt Nam). */
function nowLocalInput(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/**
 * Đóng phiên khách quên check-out (vẫn lập hóa đơn đến giờ rời ước tính), hoặc hủy phiên mở nhầm
 * (không tính tiền). Cả hai bắt buộc ghi lý do.
 */
export function CloseSessionDialog({
  kind,
  session,
  onDone,
  onClose,
}: {
  kind: CloseKind;
  session: SeatSession;
  onDone: (closed: ClosedSeatSession) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [endedAt, setEndedAt] = useState(nowLocalInput);
  const [formError, setFormError] = useState<string | null>(null);
  const name = session.customer.fullName ?? session.customer.memberCode;

  const close = useMutation({
    mutationFn: (body: { reason: string; endedAt?: string }) =>
      apiFetch<ClosedSeatSession>(`/seat-sessions/${session.id}/${kind === "manual" ? "manual-close" : "void"}`, {
        method: "POST",
        body,
      }),
    onSuccess: onDone,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) return setFormError("Phải nhập lý do.");
    if (kind === "manual") {
      const at = new Date(endedAt);
      if (Number.isNaN(at.getTime())) return setFormError("Nhập giờ rời ước tính.");
      if (at.getTime() > Date.now()) return setFormError("Giờ rời không được ở tương lai.");
      if (at.getTime() < Date.parse(session.startedAt)) return setFormError("Giờ rời không được sớm hơn giờ vào.");
      setFormError(null);
      return close.mutate({ reason: reason.trim(), endedAt: at.toISOString() });
    }
    setFormError(null);
    close.mutate({ reason: reason.trim() });
  }

  return (
    <Dialog
      title={kind === "manual" ? `Đóng phiên của ${name}` : `Hủy phiên của ${name}`}
      meta={kind === "manual" ? "/ manual-close" : "/ void"}
      onClose={onClose}
      className="max-w-md"
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm text-neutral-600">
          Vào lúc <span className="font-mono">{formatDateTime(session.startedAt)}</span>.{" "}
          {kind === "manual"
            ? "Dùng khi khách đã về mà quên check-out. Hệ thống tính tiền đến giờ rời ước tính; khách chưa trả thì hóa đơn nằm ở danh sách chưa thu."
            : "Dùng khi mở nhầm khách hoặc nhầm hình thức ngồi. Phiên hủy không tính tiền và không hoàn tác được."}
        </p>
        {kind === "manual" && (
          <Field label="Giờ rời ước tính" required>
            <Input
              type="datetime-local"
              className="font-mono"
              value={endedAt}
              onChange={(e) => setEndedAt(e.target.value)}
            />
          </Field>
        )}
        <Field label="Lý do" required>
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            placeholder={kind === "manual" ? "Khách quên check-out, camera ghi nhận rời lúc…" : "Mở nhầm khách"}
            autoFocus
          />
        </Field>
        <FormError message={formError ?? (close.isError ? close.error.message : null)} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={close.isPending}>
            Quay lại
          </Button>
          <Button type="submit" disabled={close.isPending}>
            {close.isPending ? "Đang xử lý..." : kind === "manual" ? "Đóng phiên" : "Hủy phiên"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
