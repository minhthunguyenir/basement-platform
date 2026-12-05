"use client";

import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";
import { useRequiredUser } from "./useCurrentUser";

/** Người dùng tự đổi mật khẩu (mọi vai trò). Phải nhập đúng mật khẩu hiện tại. */
export function ChangePasswordForm() {
  const me = useRequiredUser();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const change = useMutation({
    mutationFn: () =>
      apiFetch<void>("/auth/change-password", { method: "POST", body: { currentPassword: current, newPassword: next } }),
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setConfirm("");
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!current) return setFormError("Nhập mật khẩu hiện tại.");
    if (next.length < MIN_PASSWORD_LENGTH) return setFormError(`Mật khẩu mới tối thiểu ${MIN_PASSWORD_LENGTH} ký tự.`);
    if (next !== confirm) return setFormError("Hai lần nhập mật khẩu mới không khớp.");
    if (next === current) return setFormError("Mật khẩu mới phải khác mật khẩu hiện tại.");
    setFormError(null);
    change.mutate();
  }

  if (!me.data) {
    return (
      <section className="flex max-w-lg flex-col gap-4 border border-hairline bg-white p-6">
        {me.isError ? (
          <p role="alert" className="text-sm text-signal">
            {me.error.message}
          </p>
        ) : (
          <>
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <p role="status" className="text-sm text-neutral-600">
              Đang kết nối máy chủ Basement...
            </p>
          </>
        )}
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-lg flex-col gap-4 border border-hairline bg-white p-5 sm:p-6">
      <div className="flex flex-col gap-1">
        <p className="font-mono text-xs text-neutral-600">/ Tài khoản / Đổi mật khẩu</p>
        <h1 className="text-2xl font-bold">Đổi mật khẩu</h1>
        <p className="text-sm text-neutral-600">
          Đăng nhập bằng <span className="font-mono">{me.data.email ?? me.data.phone}</span>. Nên đổi mật khẩu ban đầu
          do nhân viên giao.
        </p>
      </div>
      <Field label="Mật khẩu hiện tại" required>
        <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <Field label="Mật khẩu mới" required hint={`Tối thiểu ${MIN_PASSWORD_LENGTH} ký tự.`}>
        <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} maxLength={128} />
      </Field>
      <Field label="Nhập lại mật khẩu mới" required>
        <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={128} />
      </Field>
      <FormError message={formError ?? (change.isError ? change.error.message : null)} />
      {change.isSuccess && (
        <p role="status" className="text-sm font-semibold text-available">
          Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới.
        </p>
      )}
      <Button type="submit" className="self-start" disabled={change.isPending}>
        {change.isPending ? "Đang lưu..." : "Đổi mật khẩu"}
      </Button>
    </form>
  );
}
