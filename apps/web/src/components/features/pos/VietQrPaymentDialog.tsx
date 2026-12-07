"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { confirmPosOrderVietQr, fetchPosOrder } from "@/lib/pos-api";
import type { PosOrder, VietQrPayload } from "@/types/pos";
import { formatVnd } from "../branches/format";

interface VietQrPaymentDialogProps {
  order: PosOrder;
  vietqr: VietQrPayload;
  onClose: () => void;
  onPaid: (paidOrder: PosOrder) => Promise<void>;
}

export function VietQrPaymentDialog({ order, vietqr, onClose, onPaid }: VietQrPaymentDialogProps) {
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const handledPaidRef = useRef(false);

  // Polling trạng thái đơn hàng mỗi 3 giây để tự động đóng modal khi webhook xác nhận.
  const poll = useQuery({
    queryKey: ["pos", "order-poll", order.id],
    queryFn: () => fetchPosOrder(order.id),
    refetchInterval: 3000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    const latest = poll.data;
    if (latest && latest.status === "paid" && !handledPaidRef.current) {
      handledPaidRef.current = true;
      toast.success("Đã nhận thanh toán VietQR!", {
        description: `Đơn ${latest.invoiceCode ?? latest.id.slice(0, 8)} đã chuyển sang trạng thái Đã thanh toán.`,
      });
      void onPaid(latest).then(() => onClose());
    }
  }, [poll.data, onPaid, onClose]);

  const confirmMutation = useMutation({
    mutationFn: () => confirmPosOrderVietQr(order.id),
    onSuccess: async (paidOrder) => {
      handledPaidRef.current = true;
      toast.success("Đã xác nhận thanh toán VietQR thành công.");
      await onPaid(paidOrder);
      onClose();
    },
    onError: (error) => {
      setErrorMessage(error instanceof Error ? error.message : "Không xác nhận được thanh toán.");
    },
  });

  async function copyTransferContent() {
    try {
      await navigator.clipboard.writeText(vietqr.transferContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Không sao chép được nội dung chuyển khoản.");
    }
  }

  return (
    <Dialog
      title="Thanh toán chuyển khoản VietQR"
      meta={order.invoiceCode ?? order.id.slice(0, 8).toUpperCase()}
      onClose={onClose}
      className="max-w-lg"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 rounded-[4px] border border-hairline bg-white px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-signal" aria-hidden="true" />
            <span className="text-xs font-medium text-neutral-600">
              Đang tự động kiểm tra giao dịch mỗi 3 giây...
            </span>
          </div>
          <Badge variant="signal" className="font-mono text-[10px]">
            PENDING
          </Badge>
        </div>

        {/* Ảnh QR */}
        <div className="flex justify-center rounded-[4px] border border-hairline bg-white p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={vietqr.qrUrl}
            alt={`Mã VietQR thanh toán ${vietqr.transferContent}`}
            className="h-64 w-64 object-contain sm:h-72 sm:w-72"
          />
        </div>

        {/* Thông tin chuyển khoản */}
        <div className="flex flex-col gap-2 rounded-[4px] border border-hairline bg-white p-4 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-neutral-600">Số tiền</span>
            <span className="font-mono text-lg font-bold text-signal">{formatVnd(vietqr.amount)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-neutral-600">Ngân hàng / STK</span>
            <span className="font-mono font-semibold text-ink">
              {vietqr.bankId} · {vietqr.accountNo}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-neutral-600">Chủ tài khoản</span>
            <span className="font-semibold text-ink">{vietqr.accountName}</span>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-hairline pt-2">
            <span className="text-neutral-600">Nội dung CK</span>
            <div className="flex items-center gap-2">
              <span className="rounded-[4px] border border-hairline bg-blueprint px-2 py-1 font-mono text-xs font-bold text-ink">
                {vietqr.transferContent}
              </span>
              <button
                type="button"
                onClick={() => void copyTransferContent()}
                className="rounded-full border border-hairline bg-white px-3 py-1 text-xs font-semibold text-ink hover:bg-concrete"
              >
                {copied ? "Đã chép" : "Sao chép"}
              </button>
            </div>
          </div>
        </div>

        {errorMessage && (
          <p role="alert" className="rounded-[4px] border border-signal bg-white p-3 text-xs text-signal">
            {errorMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-3">
          <Button variant="outline" onClick={onClose} disabled={confirmMutation.isPending}>
            Đóng (để chờ)
          </Button>
          <Button onClick={() => confirmMutation.mutate()} disabled={confirmMutation.isPending}>
            {confirmMutation.isPending ? "Đang xác nhận..." : "Xác nhận đã nhận tiền"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
