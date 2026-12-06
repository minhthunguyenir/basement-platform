import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type BadgeVariant = "neutral" | "signal" | "available" | "ink";

const VARIANTS: Record<BadgeVariant, string> = {
  neutral: "border-hairline bg-concrete text-neutral-600",
  signal: "border-signal bg-white text-signal",
  available: "border-available bg-white text-available",
  ink: "border-ink bg-ink text-white",
};

/** Nhãn trạng thái dáng Pill (FRONTEND_RULES mục 2). Viết theo API của shadcn/ui, chưa sinh bằng shadcn CLI. */
export function Badge({
  variant = "neutral",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
