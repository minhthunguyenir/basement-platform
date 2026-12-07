"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { PosOrder, PosOrderList, PosOrderStatus } from "@/types/pos";
import { formatDateTime } from "../billing/format";
import { formatVnd } from "../branches/format";

const STATUS_TABS: { value: PosOrderStatus | "all"; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "pending", label: "Chờ thanh toán" },
  { value: "paid", label: "Đã thanh toán" },
  { value: "cancelled", label: "Đã hủy" },
];

export const ORDER_STATUS_META: Record<
  PosOrderStatus,
  { label: string; variant: "signal" | "available" | "neutral" }
> = {
  pending: { label: "Chờ thanh toán", variant: "signal" },
  paid: { label: "Đã thanh toán", variant: "available" },
  cancelled: { label: "Đã hủy", variant: "neutral" },
};

interface ShiftOrdersPanelProps {
  data: PosOrderList | undefined;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  statusFilter: PosOrderStatus | "all";
  onStatusFilterChange: (value: PosOrderStatus | "all") => void;
  page: number;
  onPageChange: (page: number) => void;
  openingQrOrderId: string | null;
  onViewOrder: (orderId: string) => void;
  onReopenQr: (order: PosOrder) => void;
  onCancelOrder: (order: PosOrder) => void;
}

export function ShiftOrdersPanel({
  data,
  isLoading,
  error,
  onRetry,
  statusFilter,
  onStatusFilterChange,
  page,
  onPageChange,
  openingQrOrderId,
  onViewOrder,
  onReopenQr,
  onCancelOrder,
}: ShiftOrdersPanelProps) {
  const orders = data?.items ?? [];
  const pagination = data?.pagination;

  return (
    <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-xs text-neutral-600">/ 03</span>
          <h2 className="text-base font-bold text-ink">Đơn hàng trong ca</h2>
          {pagination && <span className="font-mono text-xs text-neutral-600">({pagination.total})</span>}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc trạng thái đơn hàng">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => onStatusFilterChange(tab.value)}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  active
                    ? "border-signal bg-signal text-white"
                    : "border-hairline bg-concrete text-neutral-600 hover:text-ink",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <div role="alert" className="flex flex-col gap-3 border border-signal bg-blueprint p-4 text-sm text-signal">
          <p>{error.message}</p>
          <div>
            <Button variant="outline" onClick={onRetry} className="h-9 px-4 text-xs">
              Thử lại
            </Button>
          </div>
        </div>
      ) : isLoading ? (
        <div className="flex flex-col gap-2">
          <p className="font-mono text-xs text-neutral-600">Đang kết nối máy chủ Basement...</p>
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : orders.length === 0 ? (
        <div className="border border-dashed border-hairline bg-blueprint p-8 text-center text-sm text-neutral-600">
          Chưa có đơn hàng nào khớp bộ lọc tại chi nhánh này.
        </div>
      ) : (
        <>
          {/* Bảng trên Desktop */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-hairline bg-blueprint font-mono text-[11px] uppercase text-neutral-600">
                  <th className="px-3 py-2.5">Mã đơn</th>
                  <th className="px-3 py-2.5">Thời gian</th>
                  <th className="px-3 py-2.5">Khách / Phiên</th>
                  <th className="px-3 py-2.5">Món</th>
                  <th className="px-3 py-2.5 text-right">Tổng tiền</th>
                  <th className="px-3 py-2.5">Trạng thái</th>
                  <th className="px-3 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {orders.map((order) => {
                  const meta = ORDER_STATUS_META[order.status];
                  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
                  const code = order.invoiceCode ?? order.id.slice(0, 8).toUpperCase();
                  return (
                    <tr key={order.id} className="hover:bg-blueprint/50">
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-ink">{code}</td>
                      <td className="px-3 py-3 font-mono text-xs text-neutral-600">
                        {formatDateTime(order.createdAt)}
                      </td>
                      <td className="px-3 py-3 text-xs">
                        {order.customer ? (
                          <div className="flex flex-col">
                            <span className="font-semibold text-ink">
                              {order.customer.fullName ?? order.customer.memberCode}
                            </span>
                            <span className="font-mono text-[11px] text-neutral-600">
                              {order.customer.memberCode}
                              {order.seatSession ? " · Có phiên ngồi" : ""}
                            </span>
                          </div>
                        ) : (
                          <span className="text-neutral-600">Khách lẻ</span>
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-ink">{itemCount} món</td>
                      <td className="px-3 py-3 text-right font-mono text-sm font-bold text-ink">
                        {formatVnd(order.totalAmount)}
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onViewOrder(order.id)}
                            className="rounded-full border border-hairline bg-white px-3 py-1 text-xs font-semibold text-ink hover:bg-concrete"
                          >
                            Chi tiết
                          </button>
                          {order.status === "pending" && (
                            <>
                              <button
                                type="button"
                                disabled={openingQrOrderId === order.id}
                                onClick={() => onReopenQr(order)}
                                className="rounded-full border border-ink bg-ink px-3 py-1 text-xs font-semibold text-white hover:bg-ink/85 disabled:opacity-60"
                              >
                                {openingQrOrderId === order.id ? "Đang mở..." : "Mở QR"}
                              </button>
                              <button
                                type="button"
                                onClick={() => onCancelOrder(order)}
                                className="rounded-full border border-signal bg-white px-3 py-1 text-xs font-semibold text-signal hover:bg-signal hover:text-white"
                              >
                                Hủy đơn
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Thẻ xếp dọc trên Mobile */}
          <div className="flex flex-col gap-3 md:hidden">
            {orders.map((order) => {
              const meta = ORDER_STATUS_META[order.status];
              const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
              const code = order.invoiceCode ?? order.id.slice(0, 8).toUpperCase();
              return (
                <article
                  key={order.id}
                  className="flex flex-col gap-2.5 rounded-[4px] border border-hairline bg-blueprint/60 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-ink">{code}</span>
                    <Badge variant={meta.variant}>{meta.label}</Badge>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 text-xs text-neutral-600">
                    <span>
                      {order.customer
                        ? `${order.customer.fullName ?? order.customer.memberCode} (${order.customer.memberCode})`
                        : "Khách lẻ"}
                    </span>
                    <span className="font-mono">{formatDateTime(order.createdAt)}</span>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-hairline pt-2">
                    <span className="font-mono text-xs text-neutral-600">{itemCount} món</span>
                    <span className="font-mono text-base font-bold text-ink">{formatVnd(order.totalAmount)}</span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button variant="outline" onClick={() => onViewOrder(order.id)} className="h-9 flex-1 px-3 text-xs">
                      Chi tiết
                    </Button>
                    {order.status === "pending" && (
                      <>
                        <Button
                          disabled={openingQrOrderId === order.id}
                          onClick={() => onReopenQr(order)}
                          className="h-9 flex-1 px-3 text-xs"
                        >
                          {openingQrOrderId === order.id ? "Đang mở..." : "Mở QR"}
                        </Button>
                        <button
                          type="button"
                          onClick={() => onCancelOrder(order)}
                          className="h-9 rounded-full border border-signal bg-white px-3 text-xs font-semibold text-signal hover:bg-signal hover:text-white"
                        >
                          Hủy
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Phân trang */}
          {pagination && pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-hairline pt-3 text-xs">
              <span className="font-mono text-neutral-600">
                Trang {page} / {pagination.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => onPageChange(page - 1)}
                  className="h-8 px-3 text-xs"
                >
                  Trước
                </Button>
                <Button
                  variant="outline"
                  disabled={page >= pagination.totalPages}
                  onClick={() => onPageChange(page + 1)}
                  className="h-8 px-3 text-xs"
                >
                  Sau
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
