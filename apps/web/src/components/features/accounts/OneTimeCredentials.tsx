"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

interface Credential {
  label: string;
  value: string;
}

/**
 * Thông tin đăng nhập vừa tạo/đặt lại. Mật khẩu chỉ hiện MỘT LẦN ở đây (API không lưu bản rõ, không gửi email):
 * nhân viên đọc hoặc chép cho người dùng ngay.
 */
export function OneTimeCredentials({ items, note }: { items: Credential[]; note?: string }) {
  const [copied, setCopied] = useState(false);
  const text = items.map((item) => `${item.label}: ${item.value}`).join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 border border-l-4 border-hairline border-l-signal bg-white p-4">
      <p className="text-sm font-semibold">
        Chỉ hiện một lần. Hãy đưa thông tin này cho người dùng ngay; đóng lại là không xem được mật khẩu nữa.
      </p>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr] sm:gap-y-2">
        {items.map((item) => (
          <div key={item.label} className="contents">
            <dt className="text-sm text-neutral-600">{item.label}</dt>
            <dd className="mb-2 break-all font-mono text-base font-semibold sm:mb-0">{item.value}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="text-xs text-neutral-600">{note}</p>}
      <Button variant="outline" className="self-start" onClick={() => void copy()}>
        {copied ? "Đã chép" : "Chép thông tin"}
      </Button>
    </div>
  );
}
