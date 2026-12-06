"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Customer } from "@/types/accounts";
import type { Membership, SeatingType } from "@/types/pricing";
import { SEATING_LABELS, formatDay } from "../pricing/format";

/** Khách sắp check-in: khách có mã thành viên (đã tra), hoặc khách vãng lai (chỉ có thông tin vừa nhập). */
export type CheckInCandidate =
  | { kind: "member"; customer: Customer; membership: Membership | null }
  | { kind: "guest"; phone?: string; fullName?: string };

/**
 * Xác nhận trước khi mở phiên: tên khách, mã, gói tháng (nếu có), hình thức ngồi (đổi được tại đây).
 * Nút "Check-in" được chọn sẵn để quét xong chỉ cần nhấn Enter; Esc để hủy.
 */
export function CheckInConfirmDialog({
  candidate,
  branchLabel,
  initialSeatingType,
  pending,
  onConfirm,
  onClose,
}: {
  candidate: CheckInCandidate;
  branchLabel: string;
  initialSeatingType: SeatingType;
  pending: boolean;
  onConfirm: (seatingType: SeatingType) => void;
  onClose: () => void;
}) {
  const [seatingType, setSeatingType] = useState(initialSeatingType);

  const name =
    candidate.kind === "member"
      ? (candidate.customer.fullName ?? "Khách")
      : (candidate.fullName ?? "Khách vãng lai");

  return (
    <Dialog title="Xác nhận check-in" meta={branchLabel} onClose={onClose} className="max-w-md">
      <div className="flex flex-col gap-1">
        <p className="text-lg font-bold">{name}</p>
        {candidate.kind === "member" ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-mono font-semibold">{candidate.customer.memberCode}</span>
            {candidate.customer.phone && <span className="font-mono text-neutral-600">{candidate.customer.phone}</span>}
            {candidate.customer.isGuest && <Badge>Vãng lai</Badge>}
          </p>
        ) : (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            {candidate.phone && <span className="font-mono">{candidate.phone}</span>}
            <Badge>Vãng lai</Badge>
          </p>
        )}
      </div>

      <p className="text-sm">
        {candidate.kind === "member" && candidate.membership ? (
          <>
            <Badge variant="available">Gói tháng</Badge> còn hạn đến hết{" "}
            <span className="font-mono font-semibold">{formatDay(candidate.membership.endsOn)}</span>: phiên này không
            tính tiền.
          </>
        ) : (
          <span className="text-neutral-600">Không có gói tháng: tính tiền theo giờ khi check-out.</span>
        )}
      </p>

      <fieldset className="flex flex-col gap-2">
        <legend className="pb-1 text-sm font-semibold">Hình thức ngồi</legend>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(SEATING_LABELS) as SeatingType[]).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={type === seatingType}
              onClick={() => setSeatingType(type)}
              className={cn(
                "rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
                type === seatingType ? "border-ink bg-ink text-white" : "border-hairline bg-white text-ink hover:bg-concrete",
              )}
            >
              {SEATING_LABELS[type]}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap justify-end gap-3 border-t border-hairline pt-4">
        <Button variant="outline" onClick={onClose} disabled={pending}>
          Hủy
        </Button>
        <Button onClick={() => onConfirm(seatingType)} disabled={pending} autoFocus>
          {pending ? "Đang check-in..." : "Check-in"}
        </Button>
      </div>
    </Dialog>
  );
}
