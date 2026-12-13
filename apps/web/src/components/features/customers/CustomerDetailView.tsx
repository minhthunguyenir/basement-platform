"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { BranchFolderTabs, useSelectedBranchCode } from "@/components/layout/BranchFolderTabs";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { hasRoleAt, isOwner, STAFF_ROLES } from "@/lib/roles";
import type { CustomerDetail } from "@/types/accounts";
import type { CurrentUser } from "@/types/auth";
import type { Membership } from "@/types/pricing";
import { ResetPasswordDialog } from "../accounts/AccountDialogs";
import { MemberQrCode } from "../auth/MemberQrCode";
import { formatDate, formatDuration, formatTime } from "../billing/format";
import { useActiveBranches } from "../branches/useActiveBranches";
import { MembershipList } from "../memberships/MembershipList";
import { CustomerHistory } from "./CustomerHistory";
import { EditCustomerDialog } from "./EditCustomerDialog";
import { customerName } from "./format";

type Open = "edit" | "reset" | "lock" | "unlock" | null;

const LINK_BUTTON =
  "inline-flex h-11 items-center rounded-full border border-hairline bg-white px-5 text-sm font-semibold text-ink hover:bg-concrete focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border border-hairline bg-white p-4 sm:p-5">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="font-mono text-xs text-neutral-600">{label}</dt>
      <dd className="text-sm break-all">{children}</dd>
    </div>
  );
}

/**
 * Hồ sơ một khách: thông tin, mã QR, phiên đang mở, gói tháng, lịch sử phiên ngồi và hóa đơn.
 * Sửa: khách vãng lai thì mọi nhân viên; tài khoản khách thì chủ chuỗi. Khóa, mở khóa, đặt lại mật khẩu: chủ chuỗi.
 * Dùng useSearchParams (qua BranchFolderTabs): trang phải bọc trong <Suspense>.
 */
export function CustomerDetailView({ user, customerId }: { user: CurrentUser; customerId: string }) {
  const queryClient = useQueryClient();
  const owner = isOwner(user);
  const selectedCode = useSelectedBranchCode();
  const [open, setOpen] = useState<Open>(null);

  const customer = useQuery({
    queryKey: ["customers", customerId, "detail"],
    queryFn: () => apiFetch<CustomerDetail>(`/customers/${customerId}`),
  });
  const memberships = useQuery({
    queryKey: ["customers", customerId, "memberships"],
    queryFn: () => apiFetch<Membership[]>(`/customers/${customerId}/memberships`),
  });
  const branches = useActiveBranches();
  const visible = (branches.data ?? []).filter((b) => hasRoleAt(user, STAFF_ROLES, b.id));
  const selectedBranch = selectedCode ? visible.find((b) => b.code === selectedCode) : undefined;

  const lock = useMutation({
    mutationFn: (action: "lock" | "unlock") => apiFetch(`/accounts/${customerId}/${action}`, { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      setOpen(null);
    },
  });

  const c = customer.data;
  if (!c) {
    return (
      <section className="flex flex-col gap-4 border border-hairline bg-white p-6">
        {customer.isError ? (
          <>
            <p role="alert" className="text-sm text-signal">
              {customer.error.message}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => void customer.refetch()}>Thử lại</Button>
              <Link href="/customers" className={LINK_BUTTON}>
                Về danh sách khách
              </Link>
            </div>
          </>
        ) : (
          <>
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-40 w-full" />
            <p role="status" className="text-sm text-neutral-600">
              Đang kết nối máy chủ Basement...
            </p>
          </>
        )}
      </section>
    );
  }

  const name = customerName(c);
  const self = c.id === user.id;
  const locked = c.lockedAt !== null;
  const canEdit = !locked && (c.isGuest || owner);
  const lookupValue = c.phone ?? c.memberCode;

  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs items={[{ label: "Khách hàng", href: "/customers" }, { label: name }]} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-bold">{name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold">{c.memberCode}</span>
            {c.isGuest ? <Badge>Vãng lai</Badge> : <Badge variant="ink">Thành viên</Badge>}
            {locked && <Badge variant="signal">Đã khóa {formatDate(c.lockedAt!)}</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {c.isGuest && !locked && (
            <Link href={`/counter/customers?lookup=${encodeURIComponent(lookupValue)}`} className={LINK_BUTTON}>
              Tạo tài khoản
            </Link>
          )}
          {!c.isGuest && !locked && !c.activeMembership && (
            <Link href={`/counter/memberships?lookup=${encodeURIComponent(c.memberCode)}`} className={LINK_BUTTON}>
              Bán gói tháng
            </Link>
          )}
          {canEdit && <Button variant="outline" onClick={() => setOpen("edit")}>Sửa</Button>}
          {owner && !c.isGuest && !locked && !self && (
            <>
              <Button variant="outline" onClick={() => setOpen("reset")}>
                Đặt lại mật khẩu
              </Button>
              <Button variant="outline" onClick={() => setOpen("lock")}>
                Khóa
              </Button>
            </>
          )}
          {owner && locked && <Button onClick={() => setOpen("unlock")}>Mở khóa</Button>}
        </div>
      </div>
      {!owner && !c.isGuest && !locked && (
        <p className="text-sm text-neutral-600">
          Sửa thông tin, khóa hoặc đặt lại mật khẩu tài khoản khách: liên hệ chủ chuỗi.
        </p>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Thông tin">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <dl className="grid grid-cols-1 gap-3">
              <Row label="Số điện thoại">{c.phone ? <span className="font-mono">{c.phone}</span> : "Chưa có"}</Row>
              <Row label="Email">{c.email ?? "Chưa có"}</Row>
              <Row label="Ngày tạo">
                <span className="font-mono">{formatDate(c.createdAt)}</span>
              </Row>
              <Row label="Lần ghé gần nhất (chi nhánh bạn xem được)">
                {c.lastVisitAt ? <span className="font-mono">{formatDate(c.lastVisitAt)}</span> : "Chưa ghé"}
              </Row>
            </dl>
            <MemberQrCode memberCode={c.memberCode} />
          </div>
        </Panel>

        <div className="flex flex-col gap-5">
          <Panel title="Phiên đang ngồi">
            {c.activeSession ? (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="size-2 rounded-full bg-available" aria-hidden />
                <span className="font-semibold">{c.activeSession.branch.name}</span>
                <span className="font-mono text-xs text-neutral-600">[{c.activeSession.branch.code}]</span>
                <span className="font-mono">
                  từ {formatTime(c.activeSession.startedAt)} · {formatDuration(c.activeSession.startedAt, new Date())}
                </span>
              </p>
            ) : (
              <p className="text-sm text-neutral-600">Khách không có phiên nào đang mở.</p>
            )}
          </Panel>

          <Panel title="Gói tháng">
            {memberships.data ? (
              <MembershipList
                memberships={memberships.data}
                emptyText={c.isGuest ? "Khách vãng lai không mua được gói. Tạo tài khoản trước." : "Chưa mua gói nào."}
              />
            ) : memberships.isError ? (
              <p role="alert" className="text-sm text-signal">
                {memberships.error.message}
              </p>
            ) : (
              <Skeleton className="h-14 w-full" />
            )}
          </Panel>
        </div>
      </div>

      <section className="flex flex-col">
        <h2 className="mb-2 text-lg font-bold">Lịch sử</h2>
        <BranchFolderTabs allLabel="Tất cả" branches={visible.map((b) => ({ code: b.code, name: b.name }))} />
        <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
          {selectedCode && !selectedBranch && branches.data ? (
            <p role="alert" className="text-sm text-signal">
              Bạn không có vai trò ở chi nhánh <span className="font-mono">{selectedCode}</span>.
            </p>
          ) : (
            <CustomerHistory customerId={c.id} branchId={selectedBranch?.id ?? null} />
          )}
        </div>
      </section>

      {open === "edit" && <EditCustomerDialog customer={c} onClose={() => setOpen(null)} />}
      {open === "reset" && <ResetPasswordDialog account={c} onClose={() => setOpen(null)} />}
      {(open === "lock" || open === "unlock") && (
        <ConfirmDialog
          title={open === "lock" ? `Khóa tài khoản ${name}?` : `Mở khóa tài khoản ${name}?`}
          message={
            open === "lock"
              ? "Khách bị đăng xuất ngay và không đăng nhập được nữa; mã thành viên cũng không check-in được. Có thể mở khóa sau."
              : "Khách đăng nhập lại được với mật khẩu cũ."
          }
          confirmLabel={open === "lock" ? "Khóa" : "Mở khóa"}
          pending={lock.isPending}
          error={lock.isError ? lock.error.message : null}
          onConfirm={() => lock.mutate(open)}
          onClose={() => {
            lock.reset();
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}
