"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import type { LoanItem, ReturnLoanPayload } from "@/types/loans";
import { formatMoney } from "./format";

const FIELD = "h-11 w-full border border-hairline bg-white px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-signal";

type Outcome = "returned" | "damaged" | "lost";

export function LoanReturnModal({ loan, onClose }: { loan: LoanItem; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState<Outcome>("returned");
  const [fee, setFee] = useState(String(Math.min(loan.estimatedLateFee, loan.depositAmount)));
  const [formError, setFormError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: ReturnLoanPayload) => apiFetch<unknown>(`/book-loans/${loan.id}/return`, { method: "PATCH", body }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["loans"] });
      await queryClient.invalidateQueries({ queryKey: ["books"] });
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const amount = Number(fee);
    if (!Number.isInteger(amount) || amount < 0) return setFormError("Tiền phạt phải là số nguyên không âm.");
    if (amount > loan.depositAmount) {
      return setFormError(
        loan.depositAmount === 0
          ? "Phiếu này không có tiền cọc nên không thể ghi nhận tiền phạt (nhập 0)."
          : `Tiền phạt không được vượt quá tiền cọc (${formatMoney(loan.depositAmount)}).`,
      );
    }
    setFormError(null);
    mutation.mutate({
      result: outcome === "lost" ? "lost" : "returned",
      condition: outcome === "damaged" ? "damaged" : "available",
      lateFeeAmount: amount,
    });
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="flex max-h-full w-full max-w-lg flex-col gap-4 overflow-y-auto border border-hairline bg-blueprint p-6">
        <div className="flex items-baseline justify-between border-b border-hairline pb-3">
          <h2 className="text-lg font-bold">Xác nhận trả sách</h2>
          <span className="font-mono text-xs text-neutral-600">/ PATCH return</span>
        </div>

        <div className="border border-hairline bg-white p-3 text-sm">
          <p className="font-semibold">{loan.book.title}</p>
          <p className="font-mono text-xs text-neutral-600">
            {loan.copy.barcode} · {loan.customer.full_name ?? loan.customer.email}
          </p>
        </div>

        <label className="flex flex-col gap-1 text-sm font-semibold">
          Tình trạng sách khi nhận lại
          <select className={FIELD} value={outcome} onChange={(e) => {
              const next = e.target.value as Outcome;
              setOutcome(next);
              // Báo mất: mặc định khấu trừ toàn bộ tiền cọc; ngược lại về mức phạt trễ hạn gợi ý.
              setFee(String(next === "lost" ? loan.depositAmount : Math.min(loan.estimatedLateFee, loan.depositAmount)));
            }}>
            <option value="returned">Nguyên vẹn - trả bình thường</option>
            <option value="damaged">Hư hỏng</option>
            <option value="lost">Báo mất</option>
          </select>
        </label>

        <div className="flex flex-col gap-2 border border-hairline bg-concrete p-3 text-sm">
          <p>
            Số ngày trễ hạn:{" "}
            <strong className={loan.overdueDays > 0 ? "text-signal" : ""}>{loan.overdueDays} ngày</strong>
            <span className="font-mono text-xs text-neutral-600"> (phí {formatMoney(loan.lateFeePerDay)}/ngày)</span>
          </p>
          <p>
            Tiền cọc của phiếu: <strong>{formatMoney(loan.depositAmount)}</strong>
            <span className="font-mono text-xs text-neutral-600"> (phí phạt được trừ vào tiền cọc, không vượt quá mức này)</span>
          </p>
          <label className="flex flex-col gap-1 font-semibold">
            Tiền phạt (VND) - gợi ý {formatMoney(loan.estimatedLateFee)}
            <input
              className={`${FIELD} font-mono`}
              type="number"
              min={0}
              max={loan.depositAmount}
              step={1000}
              value={fee}
              onChange={(e) => setFee(e.target.value)}
            />
          </label>
          {loan.estimatedLateFee > loan.depositAmount && (
            <p className="text-xs text-signal">
              Phí gợi ý ({formatMoney(loan.estimatedLateFee)}) lớn hơn tiền cọc nên chỉ có thể thu tối đa {formatMoney(loan.depositAmount)}.
            </p>
          )}
        </div>

        {(formError ?? (mutation.isError ? mutation.error.message : null)) && (
          <p role="alert" className="text-sm text-signal">
            {formError ?? mutation.error?.message}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? "Đang lưu..." : "Hoàn tất trả sách"}
          </Button>
        </div>
      </form>
    </div>
  );
}
