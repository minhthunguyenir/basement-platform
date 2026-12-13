"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { ApiError, apiFetch } from "@/lib/api-client";
import type { ConfirmPaymentBody, Invoice, InvoiceVietQr, UnpaidOrder } from "@/types/billing";
import { PAYMENT_METHOD_LABELS, formatDate, formatDuration, formatTime } from "../billing/format";
import { VietQrPanel } from "../billing/VietQrPanel";
import { formatVnd } from "../branches/format";
import { SEATING_LABELS } from "../pricing/format";

/**
 * Hóa đơn sau check-out, thu một lần: phần 1 tiền ngồi, phần 2 các đơn canteen của phiên chưa trả, rồi tổng cần thu.
 * Dữ liệu vẫn tách hóa đơn như cũ (phiên ngồi một hóa đơn, mỗi đơn canteen một hóa đơn); API đánh dấu đã thu tất cả
 * trong một giao dịch. Tiền mặt: bấm "Đã thu tiền mặt". Chuyển khoản: hiện mã VietQR theo tổng tiền, nhân viên tự
 * đối chiếu giao dịch rồi bấm "Đã nhận đủ tiền" (không tự xác nhận qua ngân hàng). "Để sau" giữ hóa đơn ở danh sách
 * chưa thu; mở lại thì hiện đúng mã VietQR cũ.
 *
 * Quầy bán hàng có thể thu/thêm đơn trong lúc modal đang mở: web gửi kèm danh sách đơn và tổng tiền đang hiện,
 * API thấy lệch thì trả 409, modal tải lại hóa đơn để nhân viên kiểm tra rồi xác nhận lại.
 */
export function InvoiceDialog({ invoice: initial, onClose }: { invoice: Invoice; onClose: () => void }) {
  const queryClient = useQueryClient();
  // Tải lại khi mở để thấy các đơn canteen chưa trả hiện tại (danh sách "Chưa thu tiền" có thể đã cũ).
  const current = useQuery({
    queryKey: ["invoice", initial.id],
    queryFn: () => apiFetch<Invoice>(`/invoices/${initial.id}`),
    initialData: initial,
  });
  const invoice = current.data;
  const session = invoice.seatSession;
  const orders = session?.unpaidOrders.orders ?? [];
  const seatDue = invoice.status === "unpaid" ? invoice.totalAmount : 0;
  const ordersDue = orders.reduce((sum, o) => sum + o.amount, 0);
  const dueTotal = seatDue + ordersDue;
  const hasDue = invoice.status !== "cancelled" && (invoice.status === "unpaid" || orders.length > 0);

  // Đã tạo mã VietQR từ trước (lần chuyển khoản đang chờ) thì hiện lại ngay.
  const [showQr, setShowQr] = useState(() =>
    initial.payments.some((p) => p.method === "bank_transfer" && p.status === "pending"),
  );
  const qr = useQuery({
    // Tổng tiền đổi (đơn canteen vừa thay đổi) thì lấy mã mới đúng số tiền.
    queryKey: ["invoice-vietqr", invoice.id, dueTotal],
    // API trả lại đúng nội dung chuyển khoản cũ nếu đã tạo, nên gọi lại không sinh thêm lần chuyển khoản.
    queryFn: () => apiFetch<InvoiceVietQr>(`/invoices/${invoice.id}/vietqr`, { method: "POST" }),
    enabled: showQr && hasDue && dueTotal > 0,
    staleTime: Infinity,
    retry: false,
  });
  const pay = useMutation({
    mutationFn: (body: ConfirmPaymentBody) =>
      apiFetch<Invoice>(`/invoices/${invoice.id}/payments`, { method: "POST", body }),
    onSuccess: async (paid, body) => {
      const canteen = body.orderInvoiceIds?.length ?? 0;
      toast.success(`Đã thu ${formatVnd(body.expectedTotal ?? paid.totalAmount)}`, {
        description: `${PAYMENT_METHOD_LABELS[body.method]} · hóa đơn ${paid.code}${
          canteen > 0 ? ` và ${canteen} đơn canteen` : ""
        }`,
      });
      queryClient.setQueryData(["invoice", invoice.id], paid);
      await queryClient.invalidateQueries({ queryKey: ["invoices", "unpaid", invoice.branchId] });
      onClose();
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) await current.refetch();
      await queryClient.invalidateQueries({ queryKey: ["invoices", "unpaid", invoice.branchId] });
    },
  });
  const confirm = (method: ConfirmPaymentBody["method"]) =>
    pay.mutate({ method, orderInvoiceIds: orders.map((o) => o.invoiceId), expectedTotal: dueTotal });

  const customer = invoice.customer;
  const coveredByMembership = session?.segments.some((s) => s.isCoveredByMembership) ?? false;
  // Phiên qua nửa đêm: ghi ngày cho giờ ra và cho từng đoạn, để không lẫn hai ngày.
  const multiDay = session?.endedAt ? formatDate(session.startedAt) !== formatDate(session.endedAt) : false;
  const at = (iso: string) => (multiDay ? `${formatDate(iso)} ${formatTime(iso)}` : formatTime(iso));

  return (
    <Dialog
      title={`Hóa đơn ${customer?.fullName ?? customer?.memberCode ?? ""}`}
      meta={invoice.code}
      onClose={onClose}
      className={showQr && hasDue ? "max-w-2xl" : undefined}
    >
      {session && (
        <section className="flex flex-col gap-2 text-sm">
          <h3 className="flex items-baseline justify-between gap-2 text-lg font-bold">
            <span>1. Tiền ngồi</span>
            <span className="font-mono text-base">
              {invoice.status === "paid" ? (invoice.totalAmount === 0 ? "Gói tháng" : "Đã thu") : formatVnd(seatDue)}
            </span>
          </h3>
          <p className="flex flex-wrap items-center gap-2">
            <Badge>{SEATING_LABELS[session.seatingType]}</Badge>
            {coveredByMembership && <Badge variant="available">Gói tháng</Badge>}
            <span className="font-mono">
              {multiDay ? (
                <>
                  {at(session.startedAt)} → {at(session.endedAt!)}
                </>
              ) : (
                <>
                  {formatDate(session.startedAt)} · {formatTime(session.startedAt)} →{" "}
                  {session.endedAt ? formatTime(session.endedAt) : "…"}
                </>
              )}
            </span>
            {session.endedAt && <span className="text-neutral-600">({formatDuration(session.startedAt, session.endedAt)})</span>}
          </p>
          {session.segments.length > 0 && (
            <ul className="flex flex-col divide-y divide-hairline border border-hairline bg-white">
              {session.segments.map((s) => (
                <li key={s.startedAt} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    {s.timeSlotName}{" "}
                    <span className="font-mono text-xs text-neutral-600">
                      {at(s.startedAt)}–{formatTime(s.endedAt)} · {formatVnd(s.pricePerHour)}/giờ
                    </span>
                  </span>
                  <span className="font-mono">{s.isCoveredByMembership ? "Gói" : formatVnd(s.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          {invoice.status === "unpaid" && <p className="text-xs text-neutral-600">Đã làm tròn lên 1.000 ₫.</p>}
        </section>
      )}

      {orders.length > 0 && (
        <section className="flex flex-col gap-2 text-sm">
          <h3 className="flex items-baseline justify-between gap-2 text-lg font-bold">
            <span>2. Đơn canteen chưa trả</span>
            <span className="font-mono text-base">{formatVnd(ordersDue)}</span>
          </h3>
          <ul className="flex flex-col divide-y divide-hairline border border-hairline bg-white">
            {orders.map((o) => (
              <UnpaidOrderRow key={o.invoiceId} order={o} />
            ))}
          </ul>
        </section>
      )}

      <div className="flex items-baseline justify-between border-t border-hairline pt-3">
        <span className="text-sm text-neutral-600">{hasDue ? "Tổng cần thu" : "Tổng"}</span>
        <span className="font-mono text-2xl font-bold">{formatVnd(hasDue ? dueTotal : invoice.totalAmount)}</span>
      </div>

      {hasDue ? (
        <>
          {showQr &&
            (qr.data ? (
              <VietQrPanel vietqr={qr.data.vietqr} />
            ) : qr.isError ? (
              <FormError message={qr.error.message} />
            ) : (
              <p role="status" className="text-sm text-neutral-600">
                Đang tạo mã VietQR...
              </p>
            ))}
          <FormError message={pay.isError ? pay.error.message : null} />
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="outline" onClick={onClose} disabled={pay.isPending}>
              Để sau
            </Button>
            {showQr ? (
              <>
                <Button variant="outline" onClick={() => confirm("cash")} disabled={pay.isPending || current.isFetching}>
                  Khách trả tiền mặt
                </Button>
                <Button
                  onClick={() => confirm("bank_transfer")}
                  disabled={pay.isPending || current.isFetching || !qr.data}
                >
                  {pay.isPending ? "Đang lưu..." : "Đã nhận đủ tiền"}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setShowQr(true)} disabled={pay.isPending}>
                  Chuyển khoản (VietQR)
                </Button>
                <Button onClick={() => confirm("cash")} disabled={pay.isPending || current.isFetching}>
                  {pay.isPending ? "Đang lưu..." : "Đã thu tiền mặt"}
                </Button>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="text-sm">
            {invoice.status === "paid"
              ? invoice.totalAmount === 0
                ? "Gói tháng phủ cả phiên: không thu tiền."
                : "Hóa đơn đã thu tiền."
              : "Hóa đơn đã hủy."}
          </p>
          <Button className="self-end" onClick={onClose}>
            Xong
          </Button>
        </>
      )}
    </Dialog>
  );
}

/** Một đơn canteen: mã hóa đơn, giờ gọi, các món và tiền. */
function UnpaidOrderRow({ order }: { order: UnpaidOrder }) {
  return (
    <li className="flex flex-col gap-1 px-3 py-2">
      <span className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-mono text-xs text-neutral-600">
          {order.invoiceCode} · {formatTime(order.createdAt)}
        </span>
        <span className="font-mono">{formatVnd(order.amount)}</span>
      </span>
      <ul className="flex flex-col text-neutral-600">
        {order.items.map((item, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span>
              {item.name} <span className="font-mono text-xs">× {item.quantity}</span>
            </span>
            <span className="font-mono text-xs">{formatVnd(item.unitPrice * item.quantity)}</span>
          </li>
        ))}
      </ul>
    </li>
  );
}
