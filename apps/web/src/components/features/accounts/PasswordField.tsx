"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MIN_PASSWORD_LENGTH, suggestPassword } from "@/lib/password";
import { RevealToggle } from "./RevealToggle";

/**
 * Ô "Mật khẩu ban đầu": điền sẵn chuỗi ngẫu nhiên, có nút sinh lại; nhân viên được gõ đè (tối thiểu 8 ký tự).
 * Mặc định che (người đứng cạnh quầy không nhìn thấy); bấm con mắt để hiện khi cần đọc cho khách.
 */
export function PasswordField({
  value,
  onChange,
  label = "Mật khẩu ban đầu",
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  const [revealed, setRevealed] = useState(false);

  return (
    <Field
      label={label}
      required
      hint={`Tối thiểu ${MIN_PASSWORD_LENGTH} ký tự. Gợi ý ngẫu nhiên an toàn hơn mật khẩu dùng chung; người dùng tự đổi sau khi đăng nhập.`}
    >
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Input
            type={revealed ? "text" : "password"}
            className="pr-12 font-mono"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            autoComplete="new-password"
            spellCheck={false}
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={128}
            required
          />
          <RevealToggle
            revealed={revealed}
            onToggle={() => setRevealed((v) => !v)}
            className="absolute top-1/2 right-0.5 -translate-y-1/2"
          />
        </div>
        <Button variant="outline" className="shrink-0 px-4" onClick={() => onChange(suggestPassword())}>
          Sinh lại
        </Button>
      </div>
    </Field>
  );
}
