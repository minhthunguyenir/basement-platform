"use client";

import { LoanTypeBadge } from "./LoanTypeBadge";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { readToken, useAuthToken } from "@/lib/auth-token";
import type { CurrentUser } from "@/types/auth";
import type { ListLoansResponse, LoanFilterStatus, LoanItem, LoanStats } from "@/types/loans";
import { useActiveBranches } from "../branches/useActiveBranches";
import { LoanDetailModal } from "./LoanDetailModal";
import { LoanMoney } from "./LoanMoney";
import { LoanCreateModal } from "./LoanCreateModal";
import { LoanReturnModal } from "./LoanReturnModal";
import { LOAN_STATUS_LABELS, formatDate, formatMoney } from "./format";

const LIMIT = 20;
const FIELD = "h-10 border border-hairline bg-white px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-signal";

export function LoansView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const token = useAuthToken();

  const preselectedBookId = searchParams.get("bookId")?.trim() || null;

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState("");
  const [status, setStatus] = useState<LoanFilterStatus>("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [returning, setReturning] = useState<LoanItem | null>(null);
  const [detail, setDetail] = useState<LoanItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!readToken()) router.replace("/login");
  }, [token, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const me = useQuery({
    queryKey: ["auth", "me", token],
    queryFn: () => apiFetch<CurrentUser>("/auth/me"),
    enabled: token !== null,
  });
  const isStaff = (me.data?.roles ?? []).some((r) => r.role !== "customer");
  const branches = useActiveBranches();

  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (search) params.set("search", search);
  if (branchId) params.set("branchId", branchId);
  if (status) params.set("status", status);

  const loans = useQuery({
    queryKey: ["loans", { search, branchId, status, page }],
    queryFn: () => apiFetch<ListLoansResponse>(`/book-loans?${params.toString()}`),
    enabled: token !== null,
  });

  const stats = useQuery({
    queryKey: ["loans", "stats", { branchId }],
    queryFn: () => apiFetch<LoanStats>(`/book-loans/stats${branchId ? `?branchId=${branchId}` : ""}`),
    enabled: token !== null,
  });

  function pickStatus(next: LoanFilterStatus) {
    setStatus((cur) => (cur === next ? "" : next));
    setPage(1);
  }

  const renew = useMutation({
    mutationFn: (id: string) => apiFetch<unknown>(`/book-loans/${id}/renew`, { method: "PATCH" }),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ["loans"] });
    },
    onError: (e: Error) => setActionError(e.message),
  });

  function resetFilters() {
    setSearchInput("");
    setSearch("");
    setBranchId("");
    setStatus("");
    setPage(1);
  }

  const items = loans.data?.data ?? [];
  const meta = loans.data?.meta;
  const colSpan = 8;
  const cards: { key: LoanFilterStatus | "fee"; label: string; value: string; tone?: string }[] = [
    { key: "active", label: "Đang mượn", value: String(stats.data?.active ?? "—") },
    { key: "overdue", label: "Quá hạn", value: String(stats.data?.overdue ?? "—"), tone: "text-signal" },
    { key: "completed", label: "Đã hoàn tất", value: String(stats.data?.completed ?? "—") },
    { key: "fee", label: "Tổng phí phạt đã thu", value: stats.data ? formatMoney(stats.data.totalLateFee) : "—" },
  ];

  const showCreateModal = creating || Boolean(preselectedBookId);

  function handleCloseCreateModal() {
    setCreating(false);
    if (preselectedBookId) {
      router.replace("/loans");
    }
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="font-mono text-xs text-neutral-600">/ Lưu thông</p>
          <h1 className="text-2xl font-bold">{isStaff ? "Mượn / Trả sách" : "Lịch sử mượn sách của tôi"}</h1>
        </div>
        {isStaff && <Button onClick={() => setCreating(true)}>+ Lập phiếu mượn</Button>}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => {
          const filterable = c.key !== "fee";
          const selected = filterable && status === c.key;
          return (
            <button
              key={c.key}
              type="button"
              disabled={!filterable}
              onClick={() => filterable && pickStatus(c.key as LoanFilterStatus)}
              aria-pressed={filterable ? selected : undefined}
              className={`flex flex-col gap-1 border p-4 text-left ${
                selected ? "border-ink bg-white" : "border-hairline bg-concrete"
              } ${filterable ? "hover:bg-white" : "cursor-default"}`}
            >
              <span className="font-mono text-xs text-neutral-600">/ {c.label}</span>
              <span className={`text-2xl font-bold ${c.tone ?? ""}`}>{c.value}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 border border-hairline bg-concrete p-4">
        <input
          className={`${FIELD} min-w-56 flex-1`}
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={isStaff ? "Tìm theo tên độc giả, email, mã vạch, tên sách..." : "Tìm theo tên sách, mã vạch..."}
          aria-label="Tìm kiếm"
        />
        <select
          className={FIELD}
          value={branchId}
          onChange={(e) => {
            setBranchId(e.target.value);
            setPage(1);
          }}
          aria-label="Chi nhánh"
        >
          <option value="">Mọi chi nhánh</option>
          {(branches.data ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.code} - {b.name}
            </option>
          ))}
        </select>
        <select
          className={FIELD}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as LoanFilterStatus);
            setPage(1);
          }}
          aria-label="Trạng thái"
        >
          <option value="">Tất cả</option>
          <option value="active">Đang mượn</option>
          <option value="overdue">Quá hạn</option>
          <option value="completed">Đã hoàn tất (trả / mất)</option>
          <option value="returned">Đã trả</option>
          <option value="lost">Báo mất</option>
        </select>
        <Button variant="outline" className="h-10 px-4" onClick={resetFilters}>
          Đặt lại bộ lọc
        </Button>
      </div>

      {actionError && (
        <p role="alert" className="border border-signal bg-white p-3 text-sm text-signal">
          {actionError}
        </p>
      )}
      {loans.isError && (
        <p role="alert" className="text-sm text-signal">
          {loans.error.message}
        </p>
      )}

      <div className="overflow-x-auto border border-hairline bg-white">
        <table className="w-full text-left text-sm">
          <thead className="whitespace-nowrap bg-concrete font-mono text-xs text-neutral-600">
            <tr>
              <th className="px-3 py-2">Mã vạch</th>
              <th className="px-3 py-2">Đầu sách</th>
              <th className="px-3 py-2">Độc giả</th>
              <th className="px-3 py-2">Chi nhánh</th>
              <th className="px-3 py-2">Thời gian</th>
              <th className="px-3 py-2">Cọc &amp; Phạt</th>
              <th className="px-3 py-2">Trạng thái</th>
              <th className="px-3 py-2">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {loans.isPending && (
              <tr>
                <td colSpan={colSpan} className="p-3">
                  <Skeleton className="h-16 w-full" />
                </td>
              </tr>
            )}
            {loans.isSuccess && items.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="px-3 py-6 text-center text-neutral-600">
                  Không có phiếu mượn nào.
                </td>
              </tr>
            )}
            {items.map((loan) => (
              <tr key={loan.id} className="border-t border-hairline align-top">
                <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">{loan.copy.barcode}</td>
                <td className="max-w-xs px-3 py-3">
                  <p className="font-semibold">{loan.book.title}</p>
                  <p className="text-xs text-neutral-600">{loan.book.authors}</p>
                </td>
                <td className="px-3 py-3">
                  <p>{loan.customer.full_name ?? "—"}</p>
                  <p className="font-mono text-xs text-neutral-600">{loan.customer.email ?? loan.customer.member_code}</p>
                </td>
                <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">{loan.branch.code}</td>
                <td className="px-3 py-3 font-mono text-xs">
                  <p>
                    {formatDate(loan.loanedAt)} →{" "}
                    <span className={loan.isOverdue ? "font-bold text-signal" : ""}>{formatDate(loan.dueAt)}</span>
                  </p>
                  {loan.isOverdue && (
                    <p className="font-bold text-signal">
                      Trễ {loan.overdueDays} ngày · phạt dự kiến {formatMoney(loan.estimatedLateFee)}
                    </p>
                  )}
                  {loan.returnedAt && <p className="text-neutral-600">Trả thực tế: {formatDate(loan.returnedAt)}</p>}
                </td>
                <td className="px-3 py-3">
                  <LoanMoney loan={loan} />
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <div className="mb-1">
                    <LoanTypeBadge loan={loan} />
                  </div>
                  <span
                    className={`inline-block shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs ${
                      loan.displayStatus === "overdue" || loan.displayStatus === "lost"
                        ? "border-signal text-signal"
                        : "border-hairline bg-concrete"
                    }`}
                  >
                    {LOAN_STATUS_LABELS[loan.displayStatus]}
                  </span>
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" className="h-8 px-3 text-xs" onClick={() => setDetail(loan)}>
                      Chi tiết
                    </Button>
                    {loan.status === "active" && isStaff && (
                      <Button className="h-8 px-3 text-xs" onClick={() => setReturning(loan)}>
                        Trả sách
                      </Button>
                    )}
                    {loan.canRenew && loan.status === "active" && loan.loanType === "take_home" && (
                      <Button
                        variant="outline"
                        className="h-8 px-3 text-xs"
                        disabled={renew.isPending}
                        onClick={() => {
                          setActionError(null);
                          renew.mutate(loan.id);
                        }}
                      >
                        Gia hạn +7 ngày
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {meta && (
        <div className="flex items-center justify-between text-sm">
          <span className="font-mono text-xs text-neutral-600">
            {meta.total} phiếu mượn · Trang {meta.page}/{Math.max(meta.totalPages, 1)}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" className="h-9 px-4" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              ← Trước
            </Button>
            <Button variant="outline" className="h-9 px-4" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>
              Sau →
            </Button>
          </div>
        </div>
      )}

      {showCreateModal && isStaff && (
        <LoanCreateModal
          initialBookId={preselectedBookId ?? undefined}
          onClose={handleCloseCreateModal}
        />
      )}
      {detail && <LoanDetailModal loanId={detail.id} initial={detail} onClose={() => setDetail(null)} />}
      {returning && isStaff && <LoanReturnModal loan={returning} onClose={() => setReturning(null)} />}
    </section>
  );
}
