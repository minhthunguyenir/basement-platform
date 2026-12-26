"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { hasRoleAt, isOwner, MANAGER_ROLES } from "@/lib/roles";
import type { Branch } from "@/types/branches";
import { useMe } from "../auth/useCurrentUser";
import { BranchFormDialog } from "./BranchFormDialog";
import { useActiveBranches } from "./useActiveBranches";
import { formatOpeningHours, formatVnd } from "./format";

const GRID = "grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3";

type Pending = { kind: "lock" | "unlock"; branch: Branch } | null;

/**
 * Trang chi nhánh. Ai cũng xem được danh sách (công khai). Nút thao tác chỉ hiện theo vai trò:
 * chủ chuỗi thêm/khóa/mở lại; chủ chuỗi hoặc quản lý của chi nhánh đó sửa. API và RLS vẫn kiểm tra lại.
 */
export function BranchesView() {
  const queryClient = useQueryClient();
  const me = useMe();
  const owner = isOwner(me.data);
  const [editing, setEditing] = useState<Branch | "new" | null>(null);
  const [pending, setPending] = useState<Pending>(null);

  const branches = useActiveBranches();
  const locked = useQuery({
    queryKey: ["branches", "locked"],
    queryFn: () => apiFetch<Branch[]>("/branches/locked"),
    enabled: owner,
  });

  const toggle = useMutation({
    mutationFn: ({ kind, branch }: NonNullable<Pending>) =>
      apiFetch<Branch>(`/branches/${branch.id}/${kind}`, { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["branches"] });
      setPending(null);
    },
  });

  const sorted = branches.data ?? [];

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold">Chi nhánh</h1>
        {owner && <Button onClick={() => setEditing("new")}>Thêm chi nhánh</Button>}
      </div>

      <div className="border border-hairline bg-blueprint-grid p-4 sm:p-6">
        {!branches.data ? (
          branches.isError ? (
            <div className="flex flex-col items-start gap-3 bg-white p-5">
              <p role="alert" className="text-sm text-signal">
                {branches.error.message}
              </p>
              <Button onClick={() => void branches.refetch()}>Thử lại</Button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className={GRID}>
                <Skeleton className="h-56 bg-white" />
                <Skeleton className="h-56 bg-white" />
                <Skeleton className="h-56 bg-white" />
              </div>
              <p role="status" className="text-sm text-neutral-600">
                Đang kết nối máy chủ Basement...
              </p>
            </div>
          )
        ) : sorted.length === 0 ? (
          <p className="bg-white p-5 text-sm text-neutral-600">Chưa có chi nhánh nào đang hoạt động.</p>
        ) : (
          <div className={GRID}>
            {sorted.map((branch, index) => (
              <BranchCard
                key={branch.id}
                branch={branch}
                index={index}
                canEdit={hasRoleAt(me.data, MANAGER_ROLES, branch.id)}
                canLock={owner}
                onEdit={() => setEditing(branch)}
                onLock={() => setPending({ kind: "lock", branch })}
              />
            ))}
          </div>
        )}
      </div>

      {owner && (locked.data?.length ?? 0) > 0 && (
        <div className="flex flex-col gap-3">
          <p className="font-mono text-xs text-neutral-600">/ Đã khóa</p>
          <ul className="flex flex-col divide-y divide-hairline border border-hairline bg-white">
            {locked.data!.map((branch) => (
              <li key={branch.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex flex-col">
                  <span className="font-semibold">
                    <span className="font-mono text-neutral-600">[{branch.code}]</span> {branch.name}
                  </span>
                  <span className="text-xs text-neutral-600">
                    Khóa lúc {new Date(branch.lockedAt!).toLocaleString("vi-VN")}
                  </span>
                </div>
                <Button variant="outline" onClick={() => setPending({ kind: "unlock", branch })}>
                  Mở lại
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing && (
        <BranchFormDialog branch={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />
      )}
      {pending && (
        <ConfirmDialog
          title={pending.kind === "lock" ? `Khóa chi nhánh ${pending.branch.code}?` : `Mở lại chi nhánh ${pending.branch.code}?`}
          message={
            pending.kind === "lock"
              ? "Chi nhánh sẽ ẩn khỏi danh sách và trang chỗ trống, không check-in được nữa. Chỉ khóa được khi không còn khách đang ngồi. Có thể mở lại sau."
              : "Chi nhánh sẽ hiện lại trong danh sách và nhận check-in."
          }
          confirmLabel={pending.kind === "lock" ? "Khóa" : "Mở lại"}
          pending={toggle.isPending}
          error={toggle.isError ? toggle.error.message : null}
          onConfirm={() => toggle.mutate(pending)}
          onClose={() => {
            toggle.reset();
            setPending(null);
          }}
        />
      )}
    </section>
  );
}

function BranchCard({
  branch,
  index,
  canEdit,
  canLock,
  onEdit,
  onLock,
}: {
  branch: Branch;
  index: number;
  canEdit: boolean;
  canLock: boolean;
  onEdit: () => void;
  onLock: () => void;
}) {
  return (
    <article className="flex flex-col gap-4 border border-hairline bg-white p-5">
      <div className="flex flex-col gap-1">
        <span className="font-mono text-xs text-neutral-600">
          [{String(index + 1).padStart(2, "0")} {branch.code}]
        </span>
        <h2 className="text-lg font-bold">{branch.name}</h2>
        <p className="text-sm text-neutral-600">{branch.address ?? "Chưa có địa chỉ"}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
        <dt className="text-neutral-600">Sức chứa</dt>
        <dd className="font-mono font-semibold">{branch.capacity} chỗ</dd>
        <dt className="text-neutral-600">Giờ mở cửa</dt>
        <dd className="font-mono">{formatOpeningHours(branch.openingHours)}</dd>
      </dl>
      <div className="flex flex-col gap-2 border-t border-hairline pt-3">
        <h3 className="text-sm font-semibold">
          Mượn sách mang về
          <InfoTooltip label="Giải thích phí mượn sách" className="ml-1.5 -translate-y-px">
            Tiền cọc mặc định được điền sẵn khi lập phiếu mượn sách mang về; nhân viên sửa được. Đọc tại chỗ không thu cọc.
            Trả sách trễ thì tính phí trễ hạn theo số ngày trễ và trừ vào tiền cọc, không vượt quá tiền cọc. Mất sách thì
            mất toàn bộ tiền cọc.
          </InfoTooltip>
        </h3>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
          <dt className="text-neutral-600">Tiền cọc mặc định</dt>
          <dd className="font-mono">{formatVnd(branch.defaultDepositAmount)}</dd>
          <dt className="text-neutral-600">Phí trễ hạn / ngày</dt>
          <dd className="font-mono">{formatVnd(branch.lateFeePerDay)}</dd>
        </dl>
      </div>
      {(canEdit || canLock) && (
        <div className="mt-auto flex flex-wrap gap-2 border-t border-hairline pt-4">
          {canEdit && (
            <Button variant="outline" className="h-9 px-4" onClick={onEdit}>
              Sửa
            </Button>
          )}
          {canLock && (
            <Button variant="outline" className="h-9 px-4" onClick={onLock}>
              Khóa
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
