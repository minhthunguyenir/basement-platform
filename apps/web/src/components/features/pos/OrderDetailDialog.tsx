"use client";

import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchPosOrder } from "@/lib/pos-api";
import type { PosOrder } from "@/types/pos";
import { formatDateTime, PAYMENT_METHOD_LABELS } from "../billing/format";
import { formatVnd } from "../branches/format";
import { ORDER_STATUS_META } from "./ShiftOrdersPanel";

interface OrderDetailDialogProps {
  orderId: string;
  onClose: () => void;
  onReopenQr: (order: PosOrder) => void;
  onCancelOrder: (order: PosOrder) => void;
}

export function OrderDetailDialog({ orderId, onClose, onReopenQr, onCancelOrder }: OrderDetailDialogProps) {
  const query = useQuery({
    queryKey: ["pos", "order", orderId],
    queryFn: () => fetchPosOrder(orderId),
  });

  const order = query.data;
  const meta = order ? ORDER_STATUS_META[order.status] : null;

  return (
    <Dialog
      title="Chi tiết đơn hàng POS"
      meta={order?.invoiceCode ?? orderId.slice(0, 8).toUpperCase()}
      onClose={onClose}
      className="max-w-2xl"
    >
      {query.isError ? (
        <div role="alert" className="rounded-[4px] border border-signal bg-white p-4 text-sm text-signal">
          {query.error.message}
        </div>
      ) : !order ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-hairline bg-white p-3.5 text-sm">
            <div className="flex flex-col gap-0.5">
              <span className="font-mono text-xs text-neutral-600">Tạo lúc {formatDateTime(order.createdAt)}</span>
              <span className="font-semibold text-ink">
                {order.customer
                  ? `${order.customer.fullName ?? order.customer.memberCode} (${order.customer.memberCode})`
                  : "Khách lẻ"}
              </span>
              {order.seatSession && (
                <span className="font-mono text-xs text-neutral-600">
                  Phiên ngồi: {order.seatSession.seatingType === "laptop" ? "Có laptop" : "Không laptop"} · bắt đầu{" "}
                  {formatDateTime(order.seatSession.startedAt)}
                </span>
              )}
            </div>
            {meta && <Badge variant={meta.variant}>{meta.label}</Badge>}
          </div>

          {order.cancelReason && (
            <p className="rounded-[4px] border border-hairline bg-concrete px-3.5 py-2 text-xs text-neutral-600">
              Lý do hủy: <span className="font-semibold text-ink">{order.cancelReason}</span>
            </p>
          )}

          {/* Danh sách món */}
          <div className="rounded-[4px] border border-hairline bg-white">
            <div className="border-b border-hairline bg-blueprint px-3.5 py-2 font-mono text-[11px] font-semibold uppercase text-neutral-600">
              Danh sách món ({order.items.length})
            </div>
            <ul className="divide-y divide-hairline">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{item.productName}</p>
                    <p className="font-mono text-xs text-neutral-600">
                      {formatVnd(item.unitPrice)} × {item.quantity}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-ink">{formatVnd(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between border-t border-hairline bg-blueprint px-3.5 py-2.5">
              <span className="text-sm font-semibold text-ink">Tổng tiền</span>
              <span className="font-mono text-lg font-bold text-ink">{formatVnd(order.totalAmount)}</span>
            </div>
          </div>

          {/* Lịch sử thanh toán */}
          <div className="rounded-[4px] border border-hairline bg-white">
            <div className="border-b border-hairline bg-blueprint px-3.5 py-2 font-mono text-[11px] font-semibold uppercase text-neutral-600">
              Lịch sử giao dịch thanh toán ({order.payments.length})
            </div>
            {order.payments.length === 0 ? (
              <p className="px-3.5 py-3 text-xs text-neutral-600">Chưa có giao dịch thanh toán nào.</p>
            ) : (
              <ul className="divide-y divide-hairline text-xs">
                {order.payments.map((payment) => (
                  <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-semibold text-ink">
                        {PAYMENT_METHOD_LABELS[payment.method]}
                        {payment.transferReference ? (
                          <span className="ml-2 font-mono text-neutral-600">[{payment.transferReference}]</span>
                        ) : null}
                      </span>
                      <span className="font-mono text-neutral-600">
                        Tạo: {formatDateTime(payment.createdAt)}
                        {payment.confirmedAt ? ` · Xác nhận: ${formatDateTime(payment.confirmedAt)}` : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-ink">{formatVnd(payment.amount)}</span>
                      <Badge
                        variant={
                          payment.status === "confirmed"
                            ? "available"
                            : payment.status === "pending"
                              ? "signal"
                              : "neutral"
                        }
                      >
                        {payment.status === "confirmed"
                          ? "Đã thu"
                          : payment.status === "pending"
                            ? "Đang chờ"
                            : "Đã hủy"}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-3">
            {order.status === "pending" && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    onClose();
                    onCancelOrder(order);
                  }}
                  className="border-signal text-signal hover:bg-signal hover:text-white"
                >
                  Hủy đơn
                </Button>
                <Button
                  onClick={() => {
                    onClose();
                    onReopenQr(order);
                  }}
                >
                  Mở mã VietQR
                </Button>
              </>
            )}
            <Button variant="outline" onClick={onClose}>
              Đóng
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
