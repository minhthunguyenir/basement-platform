"use client";

import { Button } from "@/components/ui/button";
import type { Invoice } from "@/types/billing";
import { formatDateTime } from "../billing/format";
import { formatVnd } from "../branches/format";

/** Hóa đơn chưa thu ở chi nhánh (khách "để sau", phiên đóng thủ công…), bấm để thu tiền. */
export function UnpaidInvoiceList({ invoices, onOpen }: { invoices: Invoice[]; onOpen: (invoice: Invoice) => void }) {
  if (invoices.length === 0) return <p className="text-sm text-neutral-600">Không có hóa đơn nào chưa thu.</p>;
  return (
    <ul className="flex flex-col divide-y divide-hairline border border-hairline">
      {invoices.map((invoice) => (
        <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="flex min-w-0 flex-col">
            <span className="text-sm font-semibold">
              {invoice.customer?.fullName ?? invoice.customer?.memberCode ?? "Khách"}
            </span>
            <span className="font-mono text-xs text-neutral-600">
              {invoice.code} · {formatDateTime(invoice.createdAt)}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono font-semibold">{formatVnd(invoice.totalAmount)}</span>
            <Button variant="outline" className="h-9 px-4" onClick={() => onOpen(invoice)}>
              Thu tiền
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
