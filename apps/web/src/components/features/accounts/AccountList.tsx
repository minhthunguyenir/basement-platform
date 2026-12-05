"use client";

import { Button } from "@/components/ui/button";
import { ROLE_LABELS } from "@/lib/roles";
import type { Account, AccountRole } from "@/types/accounts";

export type AccountAction = "grant" | "edit" | "reset" | "lock" | "unlock";

interface AccountListProps {
  accounts: Account[];
  /** Hành động được hiện cho tài khoản (chỉ ẩn/hiện; API vẫn kiểm tra quyền). */
  actionsFor: (account: Account) => AccountAction[];
  canRevoke: (role: AccountRole) => boolean;
  onAction: (action: AccountAction, account: Account) => void;
  onRevoke: (role: AccountRole, account: Account) => void;
}

const ACTION_LABELS: Record<AccountAction, string> = {
  grant: "Cấp vai trò",
  edit: "Sửa",
  reset: "Đặt lại mật khẩu",
  lock: "Khóa",
  unlock: "Mở khóa",
};

function RoleBadge({ role, onRevoke }: { role: AccountRole; onRevoke?: () => void }) {
  return (
    <li className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-concrete py-0.5 pr-1 pl-3 text-xs">
      <span className="font-semibold whitespace-nowrap">{ROLE_LABELS[role.role]}</span>
      <span className="font-mono text-neutral-600">{role.branch ? `[${role.branch.code}]` : "[Toàn chuỗi]"}</span>
      {onRevoke ? (
        <button
          type="button"
          onClick={onRevoke}
          title="Thu hồi vai trò"
          aria-label={`Thu hồi vai trò ${ROLE_LABELS[role.role]} ${role.branch?.code ?? ""}`}
          className="inline-flex size-6 items-center justify-center rounded-full text-neutral-600 hover:bg-white hover:text-signal focus-visible:outline-2 focus-visible:outline-signal"
        >
          ×
        </button>
      ) : (
        <span className="w-2" />
      )}
    </li>
  );
}

function Roles({ account, canRevoke, onRevoke }: Pick<AccountListProps, "canRevoke" | "onRevoke"> & { account: Account }) {
  if (account.roles.length === 0) return <span className="text-xs text-neutral-600">Không có vai trò bạn được xem</span>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {account.roles.map((role) => (
        <RoleBadge
          key={role.id}
          role={role}
          onRevoke={!account.lockedAt && canRevoke(role) ? () => onRevoke(role, account) : undefined}
        />
      ))}
    </ul>
  );
}

function Status({ account }: { account: Account }) {
  return account.lockedAt ? (
    <span className="inline-flex rounded-full border border-signal px-2.5 py-0.5 text-xs font-semibold text-signal">Đã khóa</span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-neutral-600">
      <span className="size-2 rounded-full bg-available" aria-hidden />
      Hoạt động
    </span>
  );
}

function Actions({ account, actionsFor, onAction }: Pick<AccountListProps, "actionsFor" | "onAction"> & { account: Account }) {
  const actions = actionsFor(account);
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((action) => (
        <Button key={action} variant="outline" className="h-8 px-3 text-xs" onClick={() => onAction(action, account)}>
          {ACTION_LABELS[action]}
        </Button>
      ))}
    </div>
  );
}

function Contact({ account }: { account: Account }) {
  return (
    <div className="flex flex-col text-sm">
      {account.phone && <span className="font-mono">{account.phone}</span>}
      {account.email && <span className="break-all text-neutral-600">{account.email}</span>}
    </div>
  );
}

/** Bảng trên màn hình rộng (≥ xl, vì sidebar chiếm 256px), thẻ xếp dọc khi hẹp hơn. */
export function AccountList(props: AccountListProps) {
  const { accounts } = props;
  return (
    <>
      <table className="hidden w-full border-collapse border border-hairline bg-white text-left xl:table">
        <thead className="bg-concrete font-mono text-xs text-neutral-600">
          <tr>
            <th className="p-3 font-normal">Họ tên / Mã</th>
            <th className="p-3 font-normal">Liên hệ</th>
            <th className="p-3 font-normal">Vai trò</th>
            <th className="p-3 font-normal">Trạng thái</th>
            <th className="p-3 font-normal">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((account) => (
            <tr key={account.id} className="border-t border-hairline align-top">
              <td className="p-3">
                <div className="font-semibold">{account.fullName ?? "(chưa có tên)"}</div>
                <div className="font-mono text-xs text-neutral-600">{account.memberCode}</div>
              </td>
              <td className="p-3">
                <Contact account={account} />
              </td>
              <td className="max-w-xs p-3">
                <Roles account={account} canRevoke={props.canRevoke} onRevoke={props.onRevoke} />
              </td>
              <td className="p-3">
                <Status account={account} />
              </td>
              <td className="p-3">
                <Actions account={account} actionsFor={props.actionsFor} onAction={props.onAction} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="flex flex-col gap-3 xl:hidden">
        {accounts.map((account) => (
          <li key={account.id} className="flex flex-col gap-3 border border-hairline bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <span className="font-semibold">{account.fullName ?? "(chưa có tên)"}</span>
                <span className="font-mono text-xs text-neutral-600">{account.memberCode}</span>
              </div>
              <Status account={account} />
            </div>
            <Contact account={account} />
            <Roles account={account} canRevoke={props.canRevoke} onRevoke={props.onRevoke} />
            <Actions account={account} actionsFor={props.actionsFor} onAction={props.onAction} />
          </li>
        ))}
      </ul>
    </>
  );
}
