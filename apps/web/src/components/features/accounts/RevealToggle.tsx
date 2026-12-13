"use client";

import { cn } from "@/lib/utils";

/** Nút hình con mắt để hiện/che mật khẩu. Mặc định che; nhân viên bấm khi cần đọc cho người dùng. */
export function RevealToggle({
  revealed,
  onToggle,
  className,
}: {
  revealed: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const label = revealed ? "Ẩn mật khẩu" : "Hiện mật khẩu";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={revealed}
      title={label}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-full text-neutral-600 hover:bg-concrete hover:text-ink focus-visible:outline-2 focus-visible:outline-signal",
        className,
      )}
    >
      <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M1.75 10S4.75 4.25 10 4.25 18.25 10 18.25 10 15.25 15.75 10 15.75 1.75 10 1.75 10Z" strokeLinejoin="round" />
        <circle cx="10" cy="10" r="2.5" />
        {!revealed && <path d="M3.5 3.5l13 13" strokeLinecap="round" />}
      </svg>
    </button>
  );
}
