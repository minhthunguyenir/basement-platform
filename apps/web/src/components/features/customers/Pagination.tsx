"use client";

import { Button } from "@/components/ui/button";

/** Phân trang đơn giản: "1–50 / 120" kèm nút Trước/Sau. Ẩn khi chỉ có một trang. */
export function Pagination({
  page,
  pageSize,
  total,
  onChange,
  disabled,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
  disabled?: boolean;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-between gap-3">
      <span className="font-mono text-xs text-neutral-600">
        {from}–{to} / {total}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          className="h-9 px-4 text-sm"
          disabled={disabled || page <= 1}
          onClick={() => onChange(page - 1)}
        >
          Trước
        </Button>
        <Button
          variant="outline"
          className="h-9 px-4 text-sm"
          disabled={disabled || page >= pages}
          onClick={() => onChange(page + 1)}
        >
          Sau
        </Button>
      </div>
    </nav>
  );
}
