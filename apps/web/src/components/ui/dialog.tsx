"use client";

import { useEffect, useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface DialogProps {
  title: string;
  /** Mã ngắn góc phải tiêu đề (JetBrains Mono), ví dụ mã hóa đơn hoặc `[01 HCM]`. Không ghi đường dẫn API. */
  meta?: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Hộp thoại phủ toàn màn hình, đóng bằng phím Esc. Viết theo API của shadcn/ui (Dialog), chưa sinh bằng shadcn CLI.
 * Trên mobile chiếm gần hết chiều rộng và cuộn được khi nội dung dài.
 */
export function Dialog({ title, meta, onClose, children, className }: DialogProps) {
  const titleId = useId();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className={cn(
          "flex max-h-full w-full max-w-xl flex-col gap-4 overflow-y-auto border border-hairline bg-blueprint p-5 sm:p-6",
          className,
        )}
      >
        <div className="flex items-baseline justify-between gap-3 border-b border-hairline pb-3">
          <h2 id={titleId} className="text-lg font-bold">
            {title}
          </h2>
          {meta && <span className="shrink-0 font-mono text-xs text-neutral-600">{meta}</span>}
        </div>
        {children}
      </div>
    </div>
  );
}
