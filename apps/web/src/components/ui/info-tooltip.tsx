"use client";

import {
  Children,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const WIDTH_PX = 256;
/** Khoảng cách tooltip với nút và với mép màn hình (px). */
const GAP_PX = 8;
const EDGE_PX = 16;
/** Rời nút sang tooltip (hoặc ngược lại) trong khoảng này thì không đóng. */
const CLOSE_DELAY_MS = 120;

const subscribeNothing = () => () => {};

/**
 * Hết câu: dấu . ! ? rồi khoảng trắng rồi chữ hoa. Đòi chữ hoa để không tách ở chữ viết tắt giữa câu
 * ("(vd. khách về chưa trả)"). Dấu chấm sau ngoặc ("(… hóa đơn). Rê chuột") vẫn tính là hết câu.
 */
const SENTENCE_BREAK = /(?<=[.!?])\s+(?=\p{Lu})/u;

/**
 * Nội dung chỉ là chữ (kể cả chữ ghép với số, vd. `Tối đa {MAX} ngày.`): mỗi câu một dòng.
 * Có phần tử JSX bên trong thì giữ nguyên, vì không tách câu an toàn được.
 */
function splitSentences(children: ReactNode): ReactNode {
  const parts = Children.toArray(children);
  if (!parts.every((part) => typeof part === "string" || typeof part === "number")) return children;
  const sentences = parts.join("").trim().split(SENTENCE_BREAK);
  if (sentences.length <= 1) return children;
  return sentences.map((sentence, index) => (
    <span key={index} className="block">
      {sentence}
    </span>
  ));
}

/**
 * Nút "i" nhỏ cạnh tiêu đề: rê chuột, Tab tới hoặc chạm (mobile) để xem câu giải thích; Esc hoặc chạm lần nữa để
 * đóng. Nội dung gắn bằng aria-describedby, nên trình đọc màn hình đọc được cả khi đang ẩn. Nội dung chữ được
 * xuống dòng sau mỗi câu (splitSentences).
 *
 * Tooltip render qua portal vào <body> với `position: fixed`, để không bị biểu đồ hay khung phía sau đè lên. Nếu
 * nằm trong cây DOM của nút, chỉ cần một tổ tiên có transform/opacity/z-index (vd. class `-translate-y-0.5` khi canh
 * nút cạnh chữ) là tooltip bị nhốt trong stacking context đó, z-index cao mấy cũng thua phần tử đứng sau.
 * Vị trí: dưới nút, canh trái; sát mép phải thì canh phải; không đủ chỗ phía dưới thì lật lên trên. Cuộn hoặc đổi
 * cỡ cửa sổ thì tính lại.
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
  const tipRef = useRef<HTMLSpanElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  // Portal cần document: lúc render ở server và lần hydrate đầu chưa có.
  const mounted = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );

  function cancelClose() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }
  function show() {
    cancelClose();
    setOpen(true);
  }
  function hide() {
    cancelClose();
    setOpen(false);
  }
  function hideSoon() {
    cancelClose();
    closeTimer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  }

  useEffect(() => cancelClose, []);

  // Đặt vị trí trước khi vẽ (sửa thẳng style, không setState) để tooltip không nháy ở chỗ cũ.
  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const button = buttonRef.current?.getBoundingClientRect();
      const tip = tipRef.current;
      if (!button || !tip) return;
      const { offsetWidth: width, offsetHeight: height } = tip;
      let left = button.left;
      if (left + width > window.innerWidth - EDGE_PX) left = Math.max(EDGE_PX, button.right - width);
      let top = button.bottom + GAP_PX;
      if (top + height > window.innerHeight - EDGE_PX && button.top - GAP_PX - height >= EDGE_PX) {
        top = button.top - GAP_PX - height;
      }
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
      tip.style.visibility = "visible";
    }
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  const tooltip = (
    <span
      ref={tipRef}
      role="tooltip"
      id={id}
      onPointerEnter={(e) => e.pointerType === "mouse" && cancelClose()}
      onPointerLeave={(e) => e.pointerType === "mouse" && hideSoon()}
      // Ẩn cho tới khi place() đặt xong vị trí.
      style={{ width: `min(${WIDTH_PX}px, calc(100vw - 2rem))`, visibility: "hidden" }}
      className={cn(
        "fixed top-0 left-0 z-70 border border-hairline bg-white px-3 py-2 text-left text-xs leading-relaxed font-normal text-ink shadow-sm",
        !open && "hidden",
      )}
    >
      {splitSentences(children)}
    </span>
  );

  return (
    <span
      // align-middle canh theo tâm nút (không theo đường chân chữ của ký tự "i" bên trong), nên nút giữa dòng chữ.
      className={cn("relative inline-flex align-middle", className)}
      onPointerEnter={(e) => e.pointerType === "mouse" && show()}
      onPointerLeave={(e) => e.pointerType === "mouse" && hideSoon()}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => (open ? hide() : show())}
        onFocus={show}
        onBlur={hide}
        onKeyDown={(e) => {
          if (e.key === "Escape") hide();
        }}
        className={cn(
          "inline-flex size-[18px] shrink-0 items-center justify-center rounded-full border font-mono text-[11px] leading-none transition-colors",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
          open ? "border-ink text-ink" : "border-hairline text-neutral-600 hover:border-ink hover:text-ink",
        )}
      >
        i
      </button>
      {mounted && createPortal(tooltip, document.body)}
    </span>
  );
}
