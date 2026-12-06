"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchFolderTabs, useSelectedBranchCode } from "@/components/layout/BranchFolderTabs";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { hasRoleAt, MANAGER_ROLES, STAFF_ROLES } from "@/lib/roles";
import type { CurrentUser } from "@/types/auth";
import type { PriceTableSlot } from "@/types/pricing";
import { useActiveBranches } from "../branches/useActiveBranches";
import { formatVnd } from "../branches/format";
import { formatDays, groupPriceRows, type PriceRow } from "./format";
import { PriceEditDialog } from "./PriceEditDialog";

/**
 * Bảng giá theo chi nhánh: khung giờ × hình thức ngồi. Nhân viên xem; quản lý chi nhánh đó hoặc chủ chuỗi sửa
 * đơn giá (API và RLS vẫn kiểm tra lại). Dùng useSearchParams (qua BranchFolderTabs): trang phải bọc trong
 * <Suspense>.
 */
export function PriceTableView({ user }: { user: CurrentUser }) {
  const selectedCode = useSelectedBranchCode();
  const [editing, setEditing] = useState<PriceRow | null>(null);

  const branches = useActiveBranches();
  const visible = (branches.data ?? []).filter((b) => hasRoleAt(user, STAFF_ROLES, b.id));
  // Bảng giá luôn theo một chi nhánh: chưa chọn tab thì lấy chi nhánh đầu tiên.
  const branch = visible.find((b) => b.code === selectedCode) ?? visible[0];
  const canEdit = branch ? hasRoleAt(user, MANAGER_ROLES, branch.id) : false;

  const table = useQuery({
    queryKey: ["price-table", branch?.id],
    queryFn: () => apiFetch<PriceTableSlot[]>(`/branches/${branch!.id}/price-table`),
    enabled: branch !== undefined,
  });
  const rows = table.data ? groupPriceRows(table.data) : [];

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <p className="font-mono text-xs text-neutral-600">/ Giá / Bảng giá</p>
        <h1 className="text-2xl font-bold">Bảng giá ngồi theo giờ</h1>
        <p className="max-w-2xl text-sm text-neutral-600">
          Tiền ngồi = đơn giá × thời gian thực tế trong từng khung giờ, cộng lại rồi làm tròn lên bội số 1.000 ₫.
          {canEdit && " Sửa giá có hiệu lực ngay cho mọi lần check-out sau đó, kể cả khách đang ngồi; hóa đơn đã lập giữ giá cũ."}
        </p>
      </div>

      {branches.isError ? (
        <ErrorBox message={branches.error.message} onRetry={() => void branches.refetch()} />
      ) : branches.data && visible.length === 0 ? (
        <p className="border border-hairline bg-white p-5 text-sm text-neutral-600">
          Bạn chưa có vai trò ở chi nhánh nào đang hoạt động.
        </p>
      ) : (
        <div className="flex flex-col">
          <BranchFolderTabs
            branches={visible.map((b) => ({ code: b.code, name: b.name }))}
            fallbackCode={branch?.code}
          />
          <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
            {branch && (
              <p className="text-sm">
                <span className="font-mono text-neutral-600">[{branch.code}]</span>{" "}
                <span className="font-semibold">{branch.name}</span>
              </p>
            )}
            {!table.data ? (
              table.isError ? (
                <ErrorBox message={table.error.message} onRetry={() => void table.refetch()} />
              ) : (
                <div className="flex flex-col gap-3">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                  <p role="status" className="text-sm text-neutral-600">
                    Đang kết nối máy chủ Basement...
                  </p>
                </div>
              )
            ) : rows.length === 0 ? (
              <p className="text-sm text-neutral-600">
                Chi nhánh chưa có khung giờ nào, nên chưa check-out được. Liên hệ chủ chuỗi để cấu hình.
              </p>
            ) : (
              <PriceRows rows={rows} canEdit={canEdit} onEdit={setEditing} />
            )}
          </div>
        </div>
      )}

      {editing && branch && (
        <PriceEditDialog branchId={branch.id} branchCode={branch.code} row={editing} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

const COLUMNS = "sm:grid sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-4";

/** Bảng trên tablet/desktop; trên mobile mỗi dòng thành một thẻ xếp dọc. */
function PriceRows({ rows, canEdit, onEdit }: { rows: PriceRow[]; canEdit: boolean; onEdit: (row: PriceRow) => void }) {
  return (
    <div className="flex flex-col border border-hairline">
      <div className={`hidden border-b border-hairline bg-concrete px-4 py-2 text-xs font-semibold text-neutral-600 ${COLUMNS}`}>
        <span>Khung giờ</span>
        <span>Ngày</span>
        <span>Có laptop / giờ</span>
        <span>Không laptop / giờ</span>
        <span className="w-16" />
      </div>
      <ul className="flex flex-col divide-y divide-hairline">
        {rows.map((row) => (
          <li key={row.key} className={`flex flex-col gap-2 px-4 py-3 ${COLUMNS}`}>
            <div className="flex flex-col">
              <span className="font-semibold">{row.name}</span>
              <span className="font-mono text-xs text-neutral-600">
                {row.startTime} - {row.endTime}
              </span>
            </div>
            <span className="font-mono text-sm">
              <span className="text-neutral-600 sm:hidden">Ngày: </span>
              {formatDays(row.days)}
            </span>
            <Price label="Có laptop" value={row.prices.laptop} />
            <Price label="Không laptop" value={row.prices.no_laptop} />
            <div className="w-16">
              {canEdit && (
                <Button variant="outline" className="h-9 px-4" onClick={() => onEdit(row)}>
                  Sửa
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Price({ label, value }: { label: string; value: number | null }) {
  return (
    <span className="font-mono text-sm">
      <span className="font-sans text-neutral-600 sm:hidden">{label}: </span>
      {value === null ? <span className="text-signal">Chưa đặt giá</span> : formatVnd(value)}
    </span>
  );
}

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 border border-hairline bg-white p-5">
      <p role="alert" className="text-sm text-signal">
        {message}
      </p>
      <Button onClick={onRetry}>Thử lại</Button>
    </div>
  );
}
