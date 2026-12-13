"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { suggestPassword } from "@/lib/password";
import { ROLE_LABELS } from "@/lib/roles";
import type { Account, CreateStaffAccountPayload, GrantableRole, UpdateAccountPayload } from "@/types/accounts";
import type { Branch } from "@/types/branches";
import { OneTimeCredentials } from "./OneTimeCredentials";
import { PasswordField } from "./PasswordField";

const SELECT =
  "h-11 w-full rounded-[4px] border border-hairline bg-white px-3 text-base text-ink focus:border-ink focus:outline-none";
const PHONE = /^\+?[0-9]{8,15}$/;

function useInvalidateAccounts() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["accounts"] });
}

function DialogActions({ pending, submitLabel, onClose }: { pending: boolean; submitLabel: string; onClose: () => void }) {
  return (
    <div className="flex flex-wrap justify-end gap-3">
      <Button variant="outline" onClick={onClose} disabled={pending}>
        Hủy
      </Button>
      <Button type="submit" disabled={pending}>
        {pending ? "Đang lưu..." : submitLabel}
      </Button>
    </div>
  );
}

function BranchSelect({ branches, value, onChange }: { branches: Branch[]; value: string; onChange: (id: string) => void }) {
  return (
    <Field label="Chi nhánh" required>
      <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            [{b.code}] {b.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

function RoleSelect({ roles, value, onChange }: { roles: GrantableRole[]; value: GrantableRole; onChange: (r: GrantableRole) => void }) {
  return (
    <Field label="Vai trò" required hint={roles.length === 1 ? "Quản lý chi nhánh chỉ cấp được vai trò nhân viên." : undefined}>
      <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value as GrantableRole)} disabled={roles.length === 1}>
        {roles.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABELS[r]}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Tạo tài khoản nhân viên tại chi nhánh: quản lý (chi nhánh mình, vai trò staff) hoặc chủ chuỗi. */
export function CreateStaffDialog({
  branches,
  roles,
  defaultBranchId,
  onClose,
}: {
  branches: Branch[];
  roles: GrantableRole[];
  defaultBranchId?: string;
  onClose: () => void;
}) {
  const invalidate = useInvalidateAccounts();
  const [branchId, setBranchId] = useState(defaultBranchId ?? branches[0]?.id ?? "");
  const [role, setRole] = useState<GrantableRole>("staff");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(suggestPassword);
  const [formError, setFormError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (payload: CreateStaffAccountPayload) =>
      apiFetch<Account>(`/branches/${branchId}/staff-accounts`, { method: "POST", body: payload }),
    onSuccess: () => void invalidate(),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!branchId) return setFormError("Chọn chi nhánh.");
    if (!fullName.trim()) return setFormError("Nhập họ tên.");
    if (!phone.trim() && !email.trim()) return setFormError("Cần số điện thoại hoặc email để đăng nhập.");
    if (phone.trim() && !PHONE.test(phone.trim())) return setFormError("Số điện thoại không hợp lệ.");
    if (password.length < 8) return setFormError("Mật khẩu tối thiểu 8 ký tự.");
    setFormError(null);
    create.mutate({
      fullName: fullName.trim(),
      phone: phone.trim() || undefined,
      email: email.trim() || undefined,
      password,
      role,
    });
  }

  if (create.data) {
    const account = create.data;
    return (
      <Dialog title="Đã tạo tài khoản" onClose={onClose}>
        <OneTimeCredentials
          items={[
            { label: "Đăng nhập", value: account.phone ?? account.email ?? "" },
            { label: "Mật khẩu", value: password, secret: true },
            { label: "Mã thành viên", value: account.memberCode },
          ]}
          note="Nhắc người dùng đổi mật khẩu sau lần đăng nhập đầu (menu Đổi mật khẩu)."
        />
        <Button className="self-end" onClick={onClose}>
          Xong
        </Button>
      </Dialog>
    );
  }

  return (
    <Dialog title="Tạo tài khoản nhân viên" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <BranchSelect branches={branches} value={branchId} onChange={setBranchId} />
          <RoleSelect roles={roles} value={role} onChange={setRole} />
        </div>
        <Field label="Họ tên" required>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={200} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Số điện thoại">
            <Input className="font-mono" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          </Field>
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} />
          </Field>
        </div>
        <PasswordField value={password} onChange={setPassword} />
        <p className="text-xs text-neutral-600">
          Người này đã có tài khoản (vd. là khách hàng)? Đóng hộp thoại, tìm tài khoản rồi dùng “Cấp vai trò”.
        </p>
        <FormError message={formError ?? (create.isError ? create.error.message : null)} />
        <DialogActions pending={create.isPending} submitLabel="Tạo tài khoản" onClose={onClose} />
      </form>
    </Dialog>
  );
}

/** Cấp vai trò tại chi nhánh cho tài khoản đã có. */
export function GrantRoleDialog({
  account,
  branches,
  roles,
  onClose,
}: {
  account: Account;
  branches: Branch[];
  roles: GrantableRole[];
  onClose: () => void;
}) {
  const invalidate = useInvalidateAccounts();
  const [branchId, setBranchId] = useState(branches[0]?.id ?? "");
  const [role, setRole] = useState<GrantableRole>("staff");

  const grant = useMutation({
    mutationFn: () => apiFetch<Account>(`/branches/${branchId}/roles`, { method: "POST", body: { userId: account.id, role } }),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });

  return (
    <Dialog title={`Cấp vai trò cho ${account.fullName ?? account.memberCode}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          grant.mutate();
        }}
        className="flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <BranchSelect branches={branches} value={branchId} onChange={setBranchId} />
          <RoleSelect roles={roles} value={role} onChange={setRole} />
        </div>
        <FormError message={grant.isError ? grant.error.message : null} />
        <DialogActions pending={grant.isPending} submitLabel="Cấp vai trò" onClose={onClose} />
      </form>
    </Dialog>
  );
}

/** Chủ chuỗi sửa họ tên, SĐT, email. */
export function EditAccountDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const invalidate = useInvalidateAccounts();
  const [fullName, setFullName] = useState(account.fullName ?? "");
  const [phone, setPhone] = useState(account.phone ?? "");
  const [email, setEmail] = useState(account.email ?? "");
  const [formError, setFormError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: (payload: UpdateAccountPayload) => apiFetch<Account>(`/accounts/${account.id}`, { method: "PATCH", body: payload }),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!fullName.trim()) return setFormError("Nhập họ tên.");
    if (!phone.trim() && !email.trim()) return setFormError("Cần số điện thoại hoặc email để đăng nhập.");
    if (phone.trim() && !PHONE.test(phone.trim())) return setFormError("Số điện thoại không hợp lệ.");
    setFormError(null);
    update.mutate({ fullName: fullName.trim(), phone: phone.trim() || null, email: email.trim() || null });
  }

  return (
    <Dialog title="Sửa tài khoản" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Họ tên" required>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={200} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Số điện thoại">
            <Input className="font-mono" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          </Field>
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} />
          </Field>
        </div>
        <FormError message={formError ?? (update.isError ? update.error.message : null)} />
        <DialogActions pending={update.isPending} submitLabel="Lưu" onClose={onClose} />
      </form>
    </Dialog>
  );
}

/** Chủ chuỗi đặt lại mật khẩu (tài khoản nhân viên hoặc khách); mật khẩu mới hiện một lần. */
export function ResetPasswordDialog({
  account,
  onClose,
}: {
  account: Pick<Account, "id" | "fullName" | "memberCode" | "phone" | "email">;
  onClose: () => void;
}) {
  const [password, setPassword] = useState(suggestPassword);
  const reset = useMutation({
    mutationFn: () => apiFetch<void>(`/accounts/${account.id}/reset-password`, { method: "POST", body: { password } }),
  });

  if (reset.isSuccess) {
    return (
      <Dialog title="Đã đặt lại mật khẩu" onClose={onClose}>
        <OneTimeCredentials
          items={[
            { label: "Đăng nhập", value: account.phone ?? account.email ?? "" },
            { label: "Mật khẩu mới", value: password, secret: true },
          ]}
          note="Phiên đăng nhập cũ của người này vẫn dùng được đến khi hết hạn (tối đa 12 giờ)."
        />
        <Button className="self-end" onClick={onClose}>
          Xong
        </Button>
      </Dialog>
    );
  }

  return (
    <Dialog title={`Đặt lại mật khẩu: ${account.fullName ?? account.memberCode}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          reset.mutate();
        }}
        className="flex flex-col gap-4"
      >
        <PasswordField label="Mật khẩu mới" value={password} onChange={setPassword} />
        <FormError message={reset.isError ? reset.error.message : null} />
        <DialogActions pending={reset.isPending} submitLabel="Đặt lại" onClose={onClose} />
      </form>
    </Dialog>
  );
}
