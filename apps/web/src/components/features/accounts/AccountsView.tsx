"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { BranchFolderTabs, useSelectedBranchCode } from "@/components/layout/BranchFolderTabs";
import { apiFetch } from "@/lib/api-client";
import { compareBranchCodes } from "@/lib/constants";
import { hasRoleAt, isOwner, MANAGER_ROLES, ROLE_LABELS } from "@/lib/roles";
import type { Account, AccountRole, GrantableRole } from "@/types/accounts";
import type { CurrentUser } from "@/types/auth";
import type { Branch } from "@/types/branches";
import { CreateStaffDialog, EditAccountDialog, GrantRoleDialog, ResetPasswordDialog } from "./AccountDialogs";
import { AccountList, type AccountAction } from "./AccountList";

type Open =
  | { kind: "create" }
  | { kind: "grant" | "edit" | "reset"; account: Account }
  | { kind: "lock" | "unlock"; account: Account }
  | { kind: "revoke"; account: Account; role: AccountRole }
  | null;

/**
 * Quản lý tài khoản nhân viên (quản lý chi nhánh, chủ chuỗi). Dùng useSearchParams (qua BranchFolderTabs):
 * trang phải bọc trong <Suspense>.
 *
 * Quản lý chi nhánh: tạo tài khoản nhân viên và cấp/thu vai trò staff tại chi nhánh mình. Sửa thông tin, khóa,
 * đặt lại mật khẩu do chủ chuỗi làm (RLS chỉ cho chủ chuỗi sửa tài khoản không phải khách vãng lai).
 */
export function AccountsView({ user }: { user: CurrentUser }) {
  const queryClient = useQueryClient();
  const owner = isOwner(user);
  const selectedCode = useSelectedBranchCode();
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Open>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQ(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const branches = useQuery({
    queryKey: ["branches", "active"],
    queryFn: () => apiFetch<Branch[]>("/branches"),
  });
  const managed = (branches.data ?? [])
    .filter((b) => hasRoleAt(user, MANAGER_ROLES, b.id))
    .sort((a, b) => compareBranchCodes(a.code, b.code));
  const selectedBranch = selectedCode ? managed.find((b) => b.code === selectedCode) : undefined;

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  else if (selectedBranch) params.set("branchId", selectedBranch.id);
  const accounts = useQuery({
    queryKey: ["accounts", { q, branchId: q ? null : (selectedBranch?.id ?? null) }],
    queryFn: () => apiFetch<Account[]>(`/accounts?${params.toString()}`),
    enabled: !selectedCode || selectedBranch !== undefined || q !== "",
  });

  const grantableRoles: GrantableRole[] = owner ? ["staff", "branch_manager"] : ["staff"];

  function actionsFor(account: Account): AccountAction[] {
    const self = account.id === user.id;
    if (account.lockedAt) return owner && !self ? ["unlock"] : [];
    const actions: AccountAction[] = managed.length > 0 ? ["grant"] : [];
    if (owner && !self) actions.push("edit", "reset", "lock");
    return actions;
  }

  function canRevoke(role: AccountRole): boolean {
    if (role.role === "staff" && role.branch) return hasRoleAt(user, MANAGER_ROLES, role.branch.id);
    return role.role === "branch_manager" && owner;
  }

  const confirm = useMutation({
    mutationFn: (target: NonNullable<Open>) => {
      if (target.kind === "revoke") return apiFetch<Account>(`/user-roles/${target.role.id}/revoke`, { method: "POST" });
      if (target.kind === "lock" || target.kind === "unlock") {
        return apiFetch<Account>(`/accounts/${target.account.id}/${target.kind}`, { method: "POST" });
      }
      throw new Error("Thao tác không hợp lệ");
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["accounts"] });
      setOpen(null);
    },
  });

  function close() {
    confirm.reset();
    setOpen(null);
  }

  const list = accounts.data ?? [];

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="font-mono text-xs text-neutral-600">/ Tài khoản</p>
          <h1 className="text-2xl font-bold">Tài khoản nhân viên</h1>
          <p className="max-w-2xl text-sm text-neutral-600">
            {owner
              ? "Chủ chuỗi: tạo tài khoản, gán quản lý chi nhánh, cấp/thu vai trò, sửa, khóa và đặt lại mật khẩu."
              : "Quản lý chi nhánh: tạo tài khoản và cấp/thu vai trò nhân viên tại chi nhánh mình. Muốn sửa thông tin, khóa hoặc đặt lại mật khẩu: liên hệ chủ chuỗi. Thu hồi vai trò nhân viên có hiệu lực ngay."}
          </p>
        </div>
        {managed.length > 0 && <Button onClick={() => setOpen({ kind: "create" })}>Tạo tài khoản nhân viên</Button>}
      </div>

      <div className="flex flex-col">
        <BranchFolderTabs allLabel="Tất cả" branches={managed.map((b) => ({ code: b.code, name: b.name }))} />
        <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Tìm tài khoản
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tên, SĐT, email hoặc mã thành viên"
            />
            <span className="text-xs font-normal text-neutral-600">
              {q
                ? "Đang tìm trong mọi tài khoản (bỏ qua bộ lọc chi nhánh). Dùng để cấp vai trò cho người đã có tài khoản."
                : "Không nhập gì: hiện tài khoản có vai trò nhân viên/quản lý/chủ chuỗi."}
            </span>
          </label>

          {selectedCode && !selectedBranch && branches.data ? (
            <p role="alert" className="text-sm text-signal">
              Bạn không quản lý chi nhánh <span className="font-mono">{selectedCode}</span>.
            </p>
          ) : !accounts.data ? (
            accounts.isError ? (
              <div className="flex flex-col items-start gap-3">
                <p role="alert" className="text-sm text-signal">
                  {accounts.error.message}
                </p>
                <Button onClick={() => void accounts.refetch()}>Thử lại</Button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <p role="status" className="text-sm text-neutral-600">
                  Đang kết nối máy chủ Basement...
                </p>
              </div>
            )
          ) : list.length === 0 ? (
            <p className="text-sm text-neutral-600">Không có tài khoản nào.</p>
          ) : (
            <AccountList
              accounts={list}
              actionsFor={actionsFor}
              canRevoke={canRevoke}
              onAction={(kind, account) =>
                setOpen(kind === "lock" || kind === "unlock" ? { kind, account } : { kind, account })
              }
              onRevoke={(role, account) => setOpen({ kind: "revoke", role, account })}
            />
          )}
        </div>
      </div>

      {open?.kind === "create" && (
        <CreateStaffDialog
          branches={managed}
          roles={grantableRoles}
          defaultBranchId={selectedBranch?.id}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "grant" && (
        <GrantRoleDialog account={open.account} branches={managed} roles={grantableRoles} onClose={() => setOpen(null)} />
      )}
      {open?.kind === "edit" && <EditAccountDialog account={open.account} onClose={() => setOpen(null)} />}
      {open?.kind === "reset" && <ResetPasswordDialog account={open.account} onClose={() => setOpen(null)} />}
      {(open?.kind === "lock" || open?.kind === "unlock" || open?.kind === "revoke") && (
        <ConfirmDialog
          {...confirmText(open)}
          pending={confirm.isPending}
          error={confirm.isError ? confirm.error.message : null}
          onConfirm={() => confirm.mutate(open)}
          onClose={close}
        />
      )}
    </section>
  );
}

function confirmText(open: Extract<NonNullable<Open>, { kind: "lock" | "unlock" | "revoke" }>) {
  const name = open.account.fullName ?? open.account.memberCode;
  if (open.kind === "revoke") {
    const where = open.role.branch ? ` tại ${open.role.branch.code}` : "";
    return {
      title: "Thu hồi vai trò?",
      message: `${name} sẽ mất vai trò ${ROLE_LABELS[open.role.role].toLowerCase()}${where} ngay ở lần thao tác kế tiếp. Tài khoản vẫn còn, có thể cấp lại sau.`,
      confirmLabel: "Thu hồi",
    };
  }
  if (open.kind === "lock") {
    return {
      title: `Khóa tài khoản ${name}?`,
      message: "Người này bị đăng xuất ngay và không đăng nhập được nữa. Có thể mở khóa sau.",
      confirmLabel: "Khóa",
    };
  }
  return {
    title: `Mở khóa tài khoản ${name}?`,
    message: "Người này đăng nhập lại được với mật khẩu cũ và các vai trò còn hiệu lực.",
    confirmLabel: "Mở khóa",
  };
}
