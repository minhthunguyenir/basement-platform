import type { LoanItem } from "@/types/loans";
import { DEPOSIT_STATUS_LABELS, formatMoney } from "./format";

const BADGE = "inline-block shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs";

/** Tóm tắt cọc & phạt của một phiếu, kèm badge màu theo trạng thái cọc. */
export function LoanMoney({ loan }: { loan: LoanItem }) {
  if (loan.depositAmount === 0 || !loan.depositStatus) {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-neutral-600">Không cọc</span>
        {loan.lateFeeAmount > 0 && <span className="font-mono text-xs text-signal">Phạt {formatMoney(loan.lateFeeAmount)}</span>}
      </div>
    );
  }
  const tone =
    loan.depositStatus === "held"
      ? "border-ink bg-white"
      : loan.depositStatus === "refunded"
        ? "border-hairline bg-concrete text-ink"
        : "border-signal text-signal";
  return (
    <div className="flex flex-col gap-1 font-mono text-xs">
      {loan.depositStatus === "held" && <span>Cọc {formatMoney(loan.depositAmount)}</span>}
      {loan.depositStatus === "refunded" && (
        <>
          {loan.lateFeeAmount > 0 && <span className="text-signal">Phạt {formatMoney(loan.lateFeeAmount)} / Cọc {formatMoney(loan.depositAmount)}</span>}
          <span>Hoàn cọc {formatMoney(loan.refundAmount)}</span>
        </>
      )}
      {loan.depositStatus === "forfeited" && (
        <span>
          Phạt {formatMoney(loan.lateFeeAmount)} / Cọc {formatMoney(loan.depositAmount)}
        </span>
      )}
      <span className={`${BADGE} w-fit ${tone}`}>{DEPOSIT_STATUS_LABELS[loan.depositStatus]}</span>
    </div>
  );
}
