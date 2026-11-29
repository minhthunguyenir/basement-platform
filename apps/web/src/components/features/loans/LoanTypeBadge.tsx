import type { LoanItem } from "@/types/loans";
import { LOAN_TYPE_LABELS, SEATING_TYPE_LABELS } from "./format";

/** Badge phân biệt phiếu Mang về / Đọc tại chỗ (schema chưa có mã ghế nên hiển thị loại chỗ ngồi của phiên). */
export function LoanTypeBadge({ loan }: { loan: Pick<LoanItem, "loanType" | "seatSession"> }) {
  const inPlace = loan.loanType === "in_place";
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs ${
        inPlace ? "border-ink bg-ink text-white" : "border-hairline bg-white"
      }`}
      title={inPlace && loan.seatSession ? SEATING_TYPE_LABELS[loan.seatSession.seatingType] : undefined}
    >
      {LOAN_TYPE_LABELS[loan.loanType]}
      {inPlace && loan.seatSession ? ` · #${loan.seatSession.id.slice(0, 4)}` : ""}
    </span>
  );
}
