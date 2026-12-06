"use client";

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Input } from "./input";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const HHMM_OR_24 = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

/** "07:30" hợp lệ; `allow24` cho phép thêm "24:00" (hết ngày, dùng cho giờ kết thúc/đóng cửa). */
export function isValidTime(value: string, allow24 = false): boolean {
  return (allow24 ? HHMM_OR_24 : HHMM).test(value);
}

/** Khi gõ: chỉ giữ số và dấu ":", tự chèn ":" sau hai số đầu ("0730" → "07:30"). */
function normalizeTyping(raw: string): string {
  const cleaned = raw.replace(/[^\d:]/g, "");
  if (cleaned.includes(":")) return cleaned.slice(0, 5);
  const digits = cleaned.slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
}

/** Khi rời ô: thêm số 0 cho đủ ("7:30" → "07:30", "7" → "07:00"). */
function normalizeBlur(value: string): string {
  const hourOnly = /^(\d{1,2})$/.exec(value);
  if (hourOnly) return `${hourOnly[1].padStart(2, "0")}:00`;
  const short = /^(\d):(\d{2})$/.exec(value);
  if (short) return `0${short[1]}:${short[2]}`;
  return value;
}

/**
 * Ô nhập giờ dạng 24 giờ (HH:MM). Không dùng `<input type="time">` vì trình duyệt hiện AM/PM theo ngôn ngữ
 * của máy và không nhập được 24:00.
 */
export function TimeInput({
  value,
  onValueChange,
  className,
  ...props
}: Omit<ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: string;
  onValueChange: (value: string) => void;
}) {
  return (
    <Input
      {...props}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="HH:MM"
      maxLength={5}
      className={cn("font-mono", className)}
      value={value}
      onChange={(e) => onValueChange(normalizeTyping(e.target.value))}
      onBlur={(e) => {
        onValueChange(normalizeBlur(value));
        props.onBlur?.(e);
      }}
    />
  );
}
