"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import type { PriceTableSlot, SeatingType, UpdatePricesPayload } from "@/types/pricing";
import { formatVnd } from "../branches/format";
import { formatDays, SEATING_LABELS, type PriceRow } from "./format";

const MAX_PRICE = 10_000_000;
const SEATING_TYPES: SeatingType[] = ["laptop", "no_laptop"];

/** "7.000" hoặc "7000" → 7000; rỗng hoặc sai → null. */
function parsePrice(raw: string): number | null {
  const digits = raw.replace(/[.\s,₫]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  return Number(digits);
}

/** Sửa đơn giá của một dòng bảng giá (áp dụng cho mọi ngày trong dòng đó). */
export function PriceEditDialog({
  branchId,
  branchCode,
  row,
  onClose,
}: {
  branchId: string;
  branchCode: string;
  row: PriceRow;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Record<SeatingType, string>>({
    laptop: row.prices.laptop === null ? "" : String(row.prices.laptop),
    no_laptop: row.prices.no_laptop === null ? "" : String(row.prices.no_laptop),
  });
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (payload: UpdatePricesPayload) =>
      apiFetch<PriceTableSlot[]>(`/branches/${branchId}/price-rules`, { method: "PUT", body: payload }),
    onSuccess: (table) => {
      queryClient.setQueryData(["price-table", branchId], table);
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = {} as Record<SeatingType, number>;
    for (const type of SEATING_TYPES) {
      const price = parsePrice(values[type]);
      if (price === null) return setFormError(`Nhập đơn giá ${SEATING_LABELS[type].toLowerCase()} (số nguyên, VND).`);
      if (price > MAX_PRICE) return setFormError(`Đơn giá tối đa ${formatVnd(MAX_PRICE)}/giờ.`);
      parsed[type] = price;
    }
    setFormError(null);
    save.mutate({
      prices: row.timeSlotIds.flatMap((timeSlotId) =>
        SEATING_TYPES.map((seatingType) => ({ timeSlotId, seatingType, pricePerHour: parsed[seatingType] })),
      ),
    });
  }

  return (
    <Dialog title={`Sửa giá: ${row.name}`} meta={`/ PUT ${branchCode} price-rules`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm">
          Khung <span className="font-mono">{row.startTime} - {row.endTime}</span>, áp dụng cho{" "}
          <span className="font-mono">{formatDays(row.days)}</span>
          {row.days.length > 1 && ` (${row.days.length} ngày)`}.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {SEATING_TYPES.map((type) => {
            const preview = parsePrice(values[type]);
            return (
              <Field
                key={type}
                label={`${SEATING_LABELS[type]} (₫/giờ)`}
                required
                hint={preview === null ? "Ví dụ 7000" : formatVnd(preview)}
              >
                <Input
                  className="font-mono"
                  inputMode="numeric"
                  value={values[type]}
                  onChange={(e) => setValues((v) => ({ ...v, [type]: e.target.value }))}
                />
              </Field>
            );
          })}
        </div>
        <p className="text-xs text-neutral-600">
          Giá mới áp dụng ngay cho mọi lần check-out sau khi lưu, kể cả khách đang ngồi. Hóa đơn đã lập giữ giá cũ.
        </p>
        <FormError message={formError ?? (save.isError ? save.error.message : null)} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Hủy
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Đang lưu..." : "Lưu giá"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
