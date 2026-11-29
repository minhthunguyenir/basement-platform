"use client";

import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { LoanTypeBadge } from "./LoanTypeBadge";
import { apiFetch } from "@/lib/api-client";
import type { LoanItem } from "@/types/loans";
import {
  COPY_STATUS_LABELS,
  DEPOSIT_METHOD_LABELS,
  DEPOSIT_STATUS_LABELS,
  LOAN_STATUS_LABELS,
  SEATING_TYPE_LABELS,
  formatDateTime,
  formatMoney,
} from "./format";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[10rem_1fr] gap-3 border-t border-hairline py-2 text-sm first:border-t-0">
      <dt className="text-neutral-600">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="font-mono text-xs text-neutral-600">/ {title}</h3>
      <dl className="border border-hairline bg-white px-3">{children}</dl>
    </section>
  );
}

function person(p: { full_name: string | null; email: string | null } | null) {
  if (!p) return "—";
  return `${p.full_name ?? "(chưa đặt tên)"}${p.email ? ` · ${p.email}` : ""}`;
}

export function LoanDetailModal({ loanId, initial, onClose }: { loanId: string; initial: LoanItem; onClose: () => void }) {
  const detail = useQuery({
    queryKey: ["loans", "detail", loanId],
    queryFn: () => apiFetch<LoanItem>(`/book-loans/${loanId}`),
    initialData: initial,
  });
  const loan = detail.data;
  const closed = loan.status === "returned" || loan.status === "lost";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true">
      <div className="flex max-h-full w-full max-w-2xl flex-col gap-4 overflow-y-auto border border-hairline bg-blueprint p-6">
        <div className="flex items-baseline justify-between border-b border-hairline pb-3">
          <h2 className="text-lg font-bold">Chi tiết phiếu mượn</h2>
          <span className="font-mono text-xs text-neutral-600">/ {loan.id.slice(0, 8)}</span>
        </div>

        <Section title="Độc giả">
          <Row label="Họ tên">{loan.customer.full_name ?? "—"}</Row>
          <Row label="Email">{loan.customer.email ?? "—"}</Row>
          <Row label="Mã thành viên">
            <span className="font-mono">{loan.customer.member_code}</span>
          </Row>
        </Section>

        <Section title="Sách">
          <Row label="Đầu sách">
            <strong>{loan.book.title}</strong>
            <p className="text-xs text-neutral-600">{loan.book.authors}</p>
          </Row>
          <Row label="Mã vạch bản sao">
            <span className="font-mono">{loan.copy.barcode}</span>
          </Row>
          <Row label="Chi nhánh">
            {loan.branch.code} - {loan.branch.name}
          </Row>
          <Row label="Tình trạng bản sao">
            {COPY_STATUS_LABELS[loan.copy.status] ?? loan.copy.status}
            {closed && <span className="text-xs text-neutral-600"> (tình trạng hiện tại, ghi nhận khi nhận lại sách)</span>}
          </Row>
        </Section>

        <Section title="Mốc thời gian">
          <Row label="Trạng thái">
            <span className={loan.displayStatus === "overdue" || loan.displayStatus === "lost" ? "font-bold text-signal" : "font-semibold"}>
              {LOAN_STATUS_LABELS[loan.displayStatus]}
            </span>
          </Row>
          <Row label="Hình thức mượn">
            <LoanTypeBadge loan={loan} />
          </Row>
          {loan.seatSession && (
            <Row label="Phiên ngồi">
              {SEATING_TYPE_LABELS[loan.seatSession.seatingType]} · vào lúc{" "}
              <span className="font-mono text-xs">{formatDateTime(loan.seatSession.startedAt)}</span>
              <span className="font-mono text-xs text-neutral-600"> · #{loan.seatSession.id.slice(0, 8)}</span>
            </Row>
          )}
          <Row label="Lập phiếu">
            <span className="font-mono text-xs">{formatDateTime(loan.loanedAt)}</span> · {person(loan.issuedBy)}
          </Row>
          <Row label="Hạn trả">
            <span className={`font-mono text-xs ${loan.isOverdue ? "font-bold text-signal" : ""}`}>{formatDateTime(loan.dueAt)}</span>
            {loan.overdueDays > 0 && <span className="text-signal"> · trễ {loan.overdueDays} ngày</span>}
          </Row>
          <Row label="Trả thực tế">
            {loan.returnedAt ? (
              <>
                <span className="font-mono text-xs">{formatDateTime(loan.returnedAt)}</span> · {person(loan.receivedBy)}
              </>
            ) : (
              "Chưa trả"
            )}
          </Row>
        </Section>

        <Section title="Đối soát tài chính">
          <Row label="Tiền cọc ban đầu">
            <span className="font-mono">{formatMoney(loan.depositAmount)}</span>
          </Row>
          <Row label="Hình thức cọc">{loan.depositMethod ? DEPOSIT_METHOD_LABELS[loan.depositMethod] : "—"}</Row>
          <Row label="Trạng thái cọc">{loan.depositStatus ? DEPOSIT_STATUS_LABELS[loan.depositStatus] : "Không có cọc"}</Row>
          <Row label="Phạt khấu trừ">
            <span className={`font-mono ${loan.lateFeeAmount > 0 ? "text-signal" : ""}`}>{formatMoney(loan.lateFeeAmount)}</span>
            {!closed && loan.estimatedLateFee > 0 && (
              <span className="text-xs text-neutral-600"> (dự kiến nếu trả hôm nay: {formatMoney(loan.estimatedLateFee)})</span>
            )}
          </Row>
          <Row label="Hoàn lại cho khách">
            <span className="font-mono">{closed ? formatMoney(loan.refundAmount) : "—"}</span>
          </Row>
        </Section>

        <Section title="Ghi chú xử lý">
          <Row label="Ghi chú">
            <span className="text-neutral-600">Hệ thống chưa lưu ghi chú trên phiếu mượn (bảng book_loans không có cột ghi chú).</span>
          </Row>
        </Section>

        <div className="flex justify-end">
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
    </div>
  );
}
