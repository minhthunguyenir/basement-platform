"use client";

import { useState } from "react";
import { toast } from "@/components/ui/toast";
import type { VietQr } from "@/types/billing";
import { formatVnd } from "../branches/format";

/**
 * Mã VietQR cho khách quét: ảnh QR, số tiền, tài khoản nhận và nội dung chuyển khoản (có nút chép).
 * Ảnh do img.vietqr.io sinh theo URL mà API trả về. Nhân viên tự đối chiếu giao dịch rồi mới xác nhận.
 */
export function VietQrPanel({ vietqr }: { vietqr: VietQr }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(vietqr.transferContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Không chép được nội dung chuyển khoản.");
    }
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div className="flex shrink-0 justify-center border border-hairline bg-white p-3">
        {/* Ảnh từ img.vietqr.io; next/image cần khai báo domain nên dùng thẻ img thường. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={vietqr.qrUrl}
          alt={`Mã VietQR, nội dung ${vietqr.transferContent}`}
          className="size-56 object-contain"
        />
      </div>
      <dl className="flex flex-1 flex-col gap-2 border border-hairline bg-white p-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-neutral-600">Số tiền</dt>
          <dd className="font-mono text-lg font-bold">{formatVnd(vietqr.amount)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-neutral-600">Ngân hàng / STK</dt>
          <dd className="font-mono font-semibold">
            {vietqr.bankId} · {vietqr.accountNo}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-neutral-600">Chủ tài khoản</dt>
          <dd className="text-right font-semibold">{vietqr.accountName}</dd>
        </div>
        <div className="flex flex-col gap-1 border-t border-hairline pt-2">
          <dt className="text-neutral-600">Nội dung chuyển khoản</dt>
          <dd className="flex items-center justify-between gap-2">
            <span className="font-mono font-bold">{vietqr.transferContent}</span>
            <button
              type="button"
              onClick={() => void copy()}
              className="rounded-full border border-hairline bg-white px-3 py-1 text-xs font-semibold hover:bg-concrete focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
            >
              {copied ? "Đã chép" : "Chép"}
            </button>
          </dd>
        </div>
        <p className="text-xs text-neutral-600">Kiểm tra đã nhận đúng số tiền và nội dung rồi mới bấm xác nhận.</p>
      </dl>
    </div>
  );
}
