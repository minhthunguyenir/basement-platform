"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-client";
import type { Invoice, InvoiceVietQr, PaymentMethod } from "@/types/billing";
import { PAYMENT_METHOD_LABELS, formatDate, formatDuration, formatTime } from "../billing/format";
import { UnpaidOrdersNotice } from "../billing/UnpaidOrdersNotice";
import { VietQrPanel } from "../billing/VietQrPanel";
import { formatVnd } from "../branches/format";
import { SEATING_LABELS } from "../pricing/format";

/**
 * Hóa đơn phiên ngồi sau check-out: số tiền, các đoạn theo khung giờ, và thu tiền.
 * Tiền mặt: bấm "Đã thu tiền mặt". Chuyển khoản: hiện mã VietQR cho khách quét, nhân viên tự đối chiếu giao dịch
 * rồi bấm "Đã nhận đủ tiền" (không tự xác nhận qua ngân hàng). "Để sau" giữ hóa đơn ở danh sách chưa thu; mở lại
 * thì hiện đúng mã VietQR cũ.
 */
export function InvoiceDialog({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const queryClient = useQueryClient();
  // Đã tạo mã VietQR từ trước (lần chuyển khoản đang chờ) thì hiện lại ngay.
  const [showQr, setShowQr] = useState(() =>
    invoice.payments.some((p) => p.method === "bank_transfer" && p.status === "pending"),
  );
  const qr = useQuery({
    queryKey: ["invoice-vietqr", invoice.id],
    // API trả lại đúng mã cũ nếu đã tạo, nên gọi lại không sinh thêm lần chuyển khoản.
    queryFn: () => apiFetch<InvoiceVietQr>(`/invoices/${invoice.id}/vietqr`, { method: "POST" }),
    enabled: showQr && invoice.status === "unpaid",
    staleTime: Infinity,
    retry: false,
  });
  const pay = useMutation({
    mutationFn: (method: PaymentMethod) =>
      apiFetch<Invoice>(`/invoices/${invoice.id}/payments`, { method: "POST", body: { method } }),
    onSuccess: async (paid, method) => {
      toast.success(`Đã thu ${formatVnd(paid.totalAmount)}`, {
        description: `${PAYMENT_METHOD_LABELS[method]} · hóa đơn ${paid.code}`,
      });
      await queryClient.invalidateQueries({ queryKey: ["invoices", "unpaid", invoice.branchId] });
      onClose();
    },
    onError: () => queryClient.invalidateQueries({ queryKey: ["invoices", "unpaid", invoice.branchId] }),
  });

  const session = invoice.seatSession;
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
      className={showQr ? "max-w-2xl" : undefined}
    >
      {session && (
        <div className="flex flex-col gap-2 text-sm">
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
          <UnpaidOrdersNotice orders={session.unpaidOrders} />
        </div>
      )}

      <div className="flex items-baseline justify-between border-t border-hairline pt-3">
        <span className="text-sm text-neutral-600">Tổng (đã làm tròn lên 1.000 ₫)</span>
        <span className="font-mono text-2xl font-bold">{formatVnd(invoice.totalAmount)}</span>
      </div>

      {invoice.status === "unpaid" ? (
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
                <Button variant="outline" onClick={() => pay.mutate("cash")} disabled={pay.isPending}>
                  Khách trả tiền mặt
                </Button>
                <Button onClick={() => pay.mutate("bank_transfer")} disabled={pay.isPending || !qr.data}>
                  {pay.isPending ? "Đang lưu..." : "Đã nhận đủ tiền"}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setShowQr(true)} disabled={pay.isPending}>
                  Chuyển khoản (VietQR)
                </Button>
                <Button onClick={() => pay.mutate("cash")} disabled={pay.isPending}>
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
