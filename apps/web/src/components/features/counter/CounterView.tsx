"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { BranchFolderTabs, useSelectedBranchCode } from "@/components/layout/BranchFolderTabs";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ApiError, apiFetch } from "@/lib/api-client";
import { hasRoleAt, STAFF_ROLES } from "@/lib/roles";
import type { CurrentUser } from "@/types/auth";
import type { Invoice } from "@/types/billing";
import type { ClosedSeatSession, SeatSession } from "@/types/seat-sessions";
import { formatDuration, formatTime } from "../billing/format";
import { unpaidOrdersText } from "../billing/UnpaidOrdersNotice";
import { useActiveBranches } from "../branches/useActiveBranches";
import { ConnectionBadge } from "../occupancy/ConnectionBadge";
import { useLiveOccupancy } from "../occupancy/useLiveOccupancy";
import { ActiveSessionList } from "./ActiveSessionList";
import { CheckInPanel } from "./CheckInPanel";
import { CloseSessionDialog, type CloseKind } from "./CloseSessionDialog";
import { InvoiceDialog } from "./InvoiceDialog";
import { UnpaidInvoiceList } from "./UnpaidInvoiceList";

/**
 * Màn hình quầy (phân hệ B): check-in/check-out bằng mã thành viên, khách vãng lai, danh sách phiên đang mở,
 * thu tiền hóa đơn. Số chỗ trống cập nhật thời gian thực qua WebSocket. Dùng useSearchParams (qua
 * BranchFolderTabs): trang phải bọc trong <Suspense>.
 */
export function CounterView({ user }: { user: CurrentUser }) {
  const queryClient = useQueryClient();
  const selectedCode = useSelectedBranchCode();
  const [checkingOut, setCheckingOut] = useState<SeatSession | null>(null);
  const [closing, setClosing] = useState<{ kind: CloseKind; session: SeatSession } | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);

  const branches = useActiveBranches();
  const workplaces = (branches.data ?? []).filter((b) => hasRoleAt(user, STAFF_ROLES, b.id));
  const branch = workplaces.find((b) => b.code === selectedCode) ?? workplaces[0];
  const branchId = branch?.id;

  const occupancy = useLiveOccupancy();
  const seats = occupancy.data?.branches.find((b) => b.branchId === branchId);

  const sessions = useQuery({
    queryKey: ["seat-sessions", "active", branchId],
    queryFn: () => apiFetch<SeatSession[]>(`/branches/${branchId}/seat-sessions/active`),
    enabled: branchId !== undefined,
  });
  const unpaid = useQuery({
    queryKey: ["invoices", "unpaid", branchId],
    queryFn: () => apiFetch<Invoice[]>(`/branches/${branchId}/invoices/unpaid`),
    enabled: branchId !== undefined,
  });

  // Quầy khác check-in/check-out làm số chỗ đổi (WebSocket): tải lại danh sách phiên của chi nhánh này.
  const occupancyVersion = `${seats?.activeSessions ?? ""}@${occupancy.data?.observedAt ?? ""}`;
  useEffect(() => {
    if (branchId) void queryClient.invalidateQueries({ queryKey: ["seat-sessions", "active", branchId] });
  }, [occupancyVersion, branchId, queryClient]);

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["seat-sessions", "active", branchId] }),
      queryClient.invalidateQueries({ queryKey: ["invoices", "unpaid", branchId] }),
    ]);
  }

  /** Phiên vừa đóng: hủy thì báo; còn lại mở hóa đơn để thu tiền. */
  async function afterClose(closed: ClosedSeatSession) {
    const name = closed.customer.fullName ?? closed.customer.memberCode;
    if (closed.invoice) {
      setInvoice(closed.invoice);
    } else {
      toast.success(`Đã hủy phiên của ${name}`, { description: "Không tính tiền." });
    }
    await refresh();
  }

  const checkOut = useMutation({
    mutationFn: (session: SeatSession) =>
      apiFetch<ClosedSeatSession>(`/seat-sessions/${session.id}/check-out`, { method: "POST" }),
    onSuccess: async (closed) => {
      setCheckingOut(null);
      await afterClose(closed);
    },
    onError: async (error) => {
      // 409: phiên vừa được quầy khác đóng, hoặc chi nhánh chưa cấu hình bảng giá.
      if (error instanceof ApiError && error.status === 409) {
        toast.error(error.message);
        setCheckingOut(null);
        await refresh();
      }
    },
  });

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">Check-in / Check-out</h1>
        </div>
        {seats && (
          <div className="flex flex-col items-end gap-1">
            <p className="text-sm">
              Còn <span className="font-mono text-2xl font-bold">{seats.freeSeats}</span>
              <span className="font-mono text-neutral-600">/{seats.capacity}</span> chỗ
            </p>
            <ConnectionBadge status={occupancy.status} observedAt={occupancy.data?.observedAt} />
          </div>
        )}
      </div>

      {branches.isError ? (
        <p role="alert" className="border border-hairline bg-white p-5 text-sm text-signal">
          {branches.error.message}
        </p>
      ) : !branches.data ? (
        <Loading />
      ) : !branch ? (
        <p className="border border-hairline bg-white p-5 text-sm text-neutral-600">
          Bạn chưa có vai trò ở chi nhánh nào đang hoạt động.
        </p>
      ) : (
        <div className="flex flex-col">
          <BranchFolderTabs
            branches={workplaces.map((b) => ({ code: b.code, name: b.name }))}
            fallbackCode={branch?.code}
          />
          <CheckInPanel
            key={branch.id}
            branchId={branch.id}
            branchLabel={`[${String(workplaces.indexOf(branch) + 1).padStart(2, "0")} ${branch.code}] ${branch.name}`}
            onCheckOut={setCheckingOut}
          />
        </div>
      )}

      {branch && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel index={1} title={`Đang ngồi${sessions.data ? ` (${sessions.data.length})` : ""}`}>
            {sessions.data ? (
              <ActiveSessionList
                sessions={sessions.data}
                onCheckOut={setCheckingOut}
                onClose={(kind, session) => setClosing({ kind, session })}
              />
            ) : sessions.isError ? (
              <Retry message={sessions.error.message} onRetry={() => void sessions.refetch()} />
            ) : (
              <Loading />
            )}
          </Panel>
          <Panel index={2} title={`Chưa thu tiền${unpaid.data?.length ? ` (${unpaid.data.length})` : ""}`}>
            {unpaid.data ? (
              <UnpaidInvoiceList invoices={unpaid.data} onOpen={setInvoice} />
            ) : unpaid.isError ? (
              <Retry message={unpaid.error.message} onRetry={() => void unpaid.refetch()} />
            ) : (
              <Loading />
            )}
          </Panel>
        </div>
      )}

      {checkingOut && (
        <ConfirmDialog
          title={`Check-out ${checkingOut.customer.fullName ?? checkingOut.customer.memberCode}?`}
          message={[
            `Vào lúc ${formatTime(checkingOut.startedAt)}, đã ngồi ${formatDuration(checkingOut.startedAt, new Date())}.`,
            checkingOut.membership ? "Khách có gói tháng: không tính tiền." : "Hệ thống tính tiền đến bây giờ.",
            unpaidOrdersText(checkingOut.unpaidOrders),
          ]
            .filter(Boolean)
            .join(" ")}
          confirmLabel="Check-out"
          pending={checkOut.isPending}
          error={checkOut.isError ? checkOut.error.message : null}
          onConfirm={() => checkOut.mutate(checkingOut)}
          onClose={() => {
            checkOut.reset();
            setCheckingOut(null);
          }}
        />
      )}
      {closing && (
        <CloseSessionDialog
          kind={closing.kind}
          session={closing.session}
          onClose={() => setClosing(null)}
          onDone={async (closed) => {
            setClosing(null);
            await afterClose(closed);
          }}
        />
      )}
      {invoice && <InvoiceDialog key={invoice.id} invoice={invoice} onClose={() => setInvoice(null)} />}
    </section>
  );
}

function Panel({ index, title, children }: { index: number; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border border-hairline bg-white p-4 sm:p-5">
      <h2 className="text-lg font-bold">
        {index}. {title}
      </h2>
      {children}
    </div>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
      <p role="status" className="text-sm text-neutral-600">
        Đang kết nối máy chủ Basement...
      </p>
    </div>
  );
}

function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <p role="alert" className="text-sm text-signal">
        {message}
      </p>
      <Button variant="outline" className="h-9 px-4" onClick={onRetry}>
        Thử lại
      </Button>
    </div>
  );
}
