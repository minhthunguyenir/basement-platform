"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const WIDTH_PX = 256;

/**
 * Nút "i" nhỏ cạnh tiêu đề: rê chuột, Tab tới hoặc chạm (mobile) để xem câu giải thích; Esc hoặc chạm lần nữa để
 * đóng. Nội dung luôn nằm trong DOM và gắn bằng aria-describedby, nên trình đọc màn hình đọc được cả khi đang ẩn.
 * Tự canh sang trái khi nút ở sát mép phải, để không tràn ngang trên mobile.
 */
export function InfoTooltip({
  label = "Giải thích",
  className,
  children,
}: {
  label?: string;
  /** Khoảng cách, chỉnh dọc khi đặt cạnh chữ (vd. "ml-2 -translate-y-0.5"). */
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);

  function show() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) setAlignRight(rect.left + WIDTH_PX > window.innerWidth - 16);
    setOpen(true);
  }

  return (
    <span
      // align-middle canh theo tâm nút (không theo đường chân chữ của ký tự "i" bên trong), nên nút giữa dòng chữ.
      className={cn("relative inline-flex align-middle", className)}
      onPointerEnter={(e) => e.pointerType === "mouse" && show()}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
        onFocus={show}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        className={cn(
          "inline-flex size-[18px] shrink-0 items-center justify-center rounded-full border font-mono text-[11px] leading-none transition-colors",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
          open ? "border-ink text-ink" : "border-hairline text-neutral-600 hover:border-ink hover:text-ink",
        )}
      >
        i
      </button>
      <span
        role="tooltip"
        id={id}
        style={{ width: `min(${WIDTH_PX}px, calc(100vw - 2rem))` }}
        className={cn(
          "absolute top-full z-30 mt-2 border border-hairline bg-white px-3 py-2 text-left text-xs leading-relaxed font-normal text-ink shadow-sm",
          alignRight ? "right-0" : "left-0",
          !open && "hidden",
        )}
      >
        {children}
      </span>
    </span>
  );
}
