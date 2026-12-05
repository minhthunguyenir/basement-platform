"use client";

import { Button } from "./button";
import { Dialog } from "./dialog";
import { FormError } from "./field";

/** Hộp thoại xác nhận thao tác (khóa, thu hồi...). */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  pending: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose} className="max-w-md">
      <p className="text-sm">{message}</p>
      <FormError message={error} />
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={onClose} disabled={pending}>
          Hủy
        </Button>
        <Button onClick={onConfirm} disabled={pending}>
          {pending ? "Đang xử lý..." : confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
