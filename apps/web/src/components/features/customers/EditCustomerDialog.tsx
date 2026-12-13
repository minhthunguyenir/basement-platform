"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import type { CustomerDetail, UpdateCustomerPayload } from "@/types/accounts";

const PHONE = /^\+?[0-9]{8,15}$/;

/**
 * Sửa họ tên, SĐT, email của khách. Khách vãng lai: mọi nhân viên; tài khoản khách: chỉ chủ chuỗi (API trả 403
 * cho vai trò khác). Tài khoản phải còn SĐT hoặc email để đăng nhập; khách vãng lai phải còn họ tên hoặc SĐT.
 */
export function EditCustomerDialog({ customer, onClose }: { customer: CustomerDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState(customer.fullName ?? "");
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [email, setEmail] = useState(customer.email ?? "");
  const [formError, setFormError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: (payload: UpdateCustomerPayload) =>
      apiFetch<CustomerDetail>(`/customers/${customer.id}`, { method: "PATCH", body: payload }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = fullName.trim();
    const tel = phone.trim().replace(/[\s.]/g, "");
    const mail = email.trim();
    if (!customer.isGuest && !name) return setFormError("Nhập họ tên.");
    if (!customer.isGuest && !tel && !mail) return setFormError("Tài khoản cần số điện thoại hoặc email để đăng nhập.");
    if (customer.isGuest && !name && !tel) return setFormError("Khách vãng lai cần họ tên hoặc số điện thoại.");
    if (tel && !PHONE.test(tel)) return setFormError("Số điện thoại không hợp lệ.");
    setFormError(null);
    update.mutate({
      // Họ tên để trống thì giữ nguyên (API không cho xóa họ tên).
      ...(name ? { fullName: name } : {}),
      phone: tel || null,
      email: mail || null,
    });
  }

  return (
    <Dialog title={customer.isGuest ? "Sửa khách vãng lai" : "Sửa tài khoản khách"} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Họ tên" required={!customer.isGuest}>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={200} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Số điện thoại" hint={customer.isGuest ? undefined : "Dùng để đăng nhập."}>
            <Input className="font-mono" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          </Field>
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} />
          </Field>
        </div>
        <FormError message={formError ?? (update.isError ? update.error.message : null)} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={update.isPending}>
            Hủy
          </Button>
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? "Đang lưu..." : "Lưu"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
