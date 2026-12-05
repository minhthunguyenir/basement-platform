"use client";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MIN_PASSWORD_LENGTH, suggestPassword } from "@/lib/password";

/**
 * Ô "Mật khẩu ban đầu": điền sẵn chuỗi ngẫu nhiên, có nút sinh lại; nhân viên được gõ đè (tối thiểu 8 ký tự).
 * Hiện dạng chữ thường (không che) vì nhân viên cần đọc cho khách; mật khẩu chỉ hiện lại một lần sau khi lưu.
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
  return (
    <Field
      label={label}
      required
      hint={`Tối thiểu ${MIN_PASSWORD_LENGTH} ký tự. Gợi ý ngẫu nhiên an toàn hơn mật khẩu dùng chung; người dùng tự đổi sau khi đăng nhập.`}
    >
      <div className="flex gap-2">
        <Input
          className="font-mono"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={128}
          required
        />
        <Button variant="outline" className="shrink-0 px-4" onClick={() => onChange(suggestPassword())}>
          Sinh lại
        </Button>
      </div>
    </Field>
  );
}
