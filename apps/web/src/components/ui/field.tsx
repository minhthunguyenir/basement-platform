import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Nhãn + ô nhập + gợi ý, xếp dọc. */
export function Field({
  label,
  hint,
  required,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex flex-col gap-1 text-sm font-semibold", className)}>
      <span>
        {label}
        {required && <span className="text-signal"> *</span>}
      </span>
      {children}
      {hint && <span className="text-xs font-normal text-neutral-600">{hint}</span>}
    </label>
  );
}

/** Thông báo lỗi dưới form. */
export function FormError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-signal">
      {message}
    </p>
  );
}
