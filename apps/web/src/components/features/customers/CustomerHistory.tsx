"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { CustomerInvoice, CustomerSession, InvoiceStatus, Page } from "@/types/accounts";
import type { Invoice } from "@/types/billing";
import { formatDate, formatDuration, formatTime } from "../billing/format";
import { formatVnd } from "../branches/format";
import { InvoiceDialog } from "../counter/InvoiceDialog";
import { SEATING_LABELS } from "../pricing/format";
import { INVOICE_KIND_LABELS, INVOICE_STATUS_LABELS, SESSION_STATUS_LABELS } from "./format";
import { Pagination } from "./Pagination";

const PAGE_SIZE = 20;

type Tab = "sessions" | "invoices";

function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const variant = status === "unpaid" ? "signal" : status === "paid" ? "available" : "neutral";
  return <Badge variant={variant}>{INVOICE_STATUS_LABELS[status]}</Badge>;
}

function BranchCode({ code, name }: { code: string; name: string }) {
  return (
    <span className="font-mono text-xs text-neutral-600" title={name}>
      [{code}]
    </span>
  );
}

function useHistory<T>(customerId: string, path: Tab, branchId: string | null, page: number, enabled: boolean) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (branchId) params.set("branchId", branchId);
  const apiPath = path === "sessions" ? "seat-sessions" : "invoices";
  return useQuery({
    queryKey: ["customers", customerId, path, { branchId, page }],
    queryFn: () => apiFetch<Page<T>>(`/customers/${customerId}/${apiPath}?${params.toString()}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}

function SessionRow({ session }: { session: CustomerSession }) {
  const sameDay = session.endedAt && formatDate(session.startedAt) === formatDate(session.endedAt);
  return (
    <li className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <span className="font-mono">{formatDate(session.startedAt)}</span>
          <BranchCode code={session.branch.code} name={session.branch.name} />
          <span className="font-normal text-neutral-600">{SEATING_LABELS[session.seatingType]}</span>
        </span>
        <span className="font-mono text-xs text-neutral-600">
          {formatTime(session.startedAt)} – {session.endedAt ? `${sameDay ? "" : `${formatDate(session.endedAt)} `}${formatTime(session.endedAt)}` : "…"}
          {session.endedAt && ` · ${formatDuration(session.startedAt, session.endedAt)}`}
        </span>
        {(session.closeReason || session.voidReason) && (
          <span className="text-xs text-neutral-600">
            {session.voidReason ? `Lý do hủy: ${session.voidReason}` : `Đóng thủ công: ${session.closeReason}`}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {session.status !== "closed" && (
          <Badge variant={session.status === "active" ? "available" : "neutral"}>{SESSION_STATUS_LABELS[session.status]}</Badge>
        )}
        {session.coveredByMembership && <Badge>Gói tháng</Badge>}
        {session.invoice && (
          <>
            <span className="font-mono text-sm">{formatVnd(session.invoice.totalAmount)}</span>
            <InvoiceStatusBadge status={session.invoice.status} />
          </>
        )}
      </div>
    </li>
  );
}

function InvoiceRow({ invoice, onPay }: { invoice: CustomerInvoice; onPay: (id: string) => void }) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <span className="font-mono">{invoice.code}</span>
          <BranchCode code={invoice.branch.code} name={invoice.branch.name} />
          <span className="font-normal text-neutral-600">{INVOICE_KIND_LABELS[invoice.kind]}</span>
        </span>
        <span className="font-mono text-xs text-neutral-600">
          {formatDate(invoice.createdAt)} {formatTime(invoice.createdAt)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm">{formatVnd(invoice.totalAmount)}</span>
        <InvoiceStatusBadge status={invoice.status} />
        {invoice.status === "unpaid" &&
          (invoice.kind === "order" ? (
            <span className="text-xs text-neutral-600">Thu ở Quầy bán hàng</span>
          ) : (
            <Button variant="outline" className="h-8 px-3 text-xs" onClick={() => onPay(invoice.id)}>
              Thu tiền
            </Button>
          ))}
      </div>
    </li>
  );
}

/**
 * Lịch sử phiên ngồi và hóa đơn của một khách. RLS chỉ trả dữ liệu ở chi nhánh người xem có vai trò;
 * `branchId` (tab chi nhánh đang chọn) lọc thêm trên giao diện.
 */
export function CustomerHistory({ customerId, branchId }: { customerId: string; branchId: string | null }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("sessions");
  const [page, setPage] = useState<Record<Tab, number>>({ sessions: 1, invoices: 1 });
  const [payingId, setPayingId] = useState<string | null>(null);
  // Đổi chi nhánh thì về trang 1 (đặt state trong lúc render khi prop đổi, theo khuyến nghị của React).
  const [lastBranch, setLastBranch] = useState(branchId);
  if (lastBranch !== branchId) {
    setLastBranch(branchId);
    setPage({ sessions: 1, invoices: 1 });
  }

  const sessions = useHistory<CustomerSession>(customerId, "sessions", branchId, page.sessions, tab === "sessions");
  const invoices = useHistory<CustomerInvoice>(customerId, "invoices", branchId, page.invoices, tab === "invoices");
  const paying = useQuery({
    queryKey: ["invoice", payingId],
    queryFn: () => apiFetch<Invoice>(`/invoices/${payingId}`),
    enabled: payingId !== null,
  });

  const current = tab === "sessions" ? sessions : invoices;
  const data = current.data;

  function closeInvoice() {
    setPayingId(null);
    void queryClient.invalidateQueries({ queryKey: ["customers", customerId] });
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Lịch sử" className="flex gap-1.5">
        {(
          [
            ["sessions", "Phiên ngồi"],
            ["invoices", "Hóa đơn"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
              tab === value ? "border-ink bg-ink text-white" : "border-hairline bg-white text-neutral-600 hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {!data ? (
        current.isError ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-sm text-signal">
              {current.error.message}
            </p>
            <Button onClick={() => void current.refetch()}>Thử lại</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <p role="status" className="text-sm text-neutral-600">
              Đang kết nối máy chủ Basement...
            </p>
          </div>
        )
      ) : data.items.length === 0 ? (
        <p className="text-sm text-neutral-600">
          {tab === "sessions" ? "Chưa có phiên ngồi nào" : "Chưa có hóa đơn nào"} ở chi nhánh bạn được xem.
        </p>
      ) : (
        <div className={cn("flex flex-col gap-4", current.isPlaceholderData && "opacity-60")}>
          <ul className="flex flex-col divide-y divide-hairline border border-hairline">
            {tab === "sessions"
              ? sessions.data?.items.map((s) => <SessionRow key={s.id} session={s} />)
              : invoices.data?.items.map((i) => <InvoiceRow key={i.id} invoice={i} onPay={setPayingId} />)}
          </ul>
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            disabled={current.isFetching}
            onChange={(next) => setPage((prev) => ({ ...prev, [tab]: next }))}
          />
        </div>
      )}

      {payingId && paying.isError && (
        <p role="alert" className="text-sm text-signal">
          {paying.error.message}
        </p>
      )}
      {payingId && paying.data && <InvoiceDialog invoice={paying.data} onClose={closeInvoice} />}
    </div>
  );
}
