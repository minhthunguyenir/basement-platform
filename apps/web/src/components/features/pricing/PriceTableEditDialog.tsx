"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TimeInput, isValidTime } from "@/components/ui/time-input";
import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { PriceTableRowPayload, PriceTableSlot, SeatingType } from "@/types/pricing";
import { DAY_SHORT, SEATING_LABELS, type PriceRow } from "./format";

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
const MAX_PRICE = 10_000_000;

/** Một dòng đang sửa; giá giữ dạng chuỗi để gõ thoải mái ("7.000"). */
interface Draft {
  key: number;
  name: string;
  startTime: string;
  endTime: string;
  days: number[];
  prices: Record<SeatingType, string>;
}

let nextKey = 0;

function draft(row: Omit<Draft, "key">): Draft {
  nextKey += 1;
  return { ...row, key: nextKey };
}

function fromRow(row: PriceRow): Draft {
  return draft({
    name: row.name,
    startTime: row.startTime,
    endTime: row.endTime,
    days: [...row.days],
    prices: { laptop: row.prices.laptop?.toString() ?? "", no_laptop: row.prices.no_laptop?.toString() ?? "" },
  });
}

/** Mẫu mặc định (giống seed): giờ vắng 00:00–16:00, giờ đông 16:00–24:00, cả tuần. */
function defaultTemplate(): Draft[] {
  return [
    draft({ name: "Giờ vắng", startTime: "00:00", endTime: "16:00", days: ALL_DAYS, prices: { laptop: "7000", no_laptop: "4000" } }),
    draft({ name: "Giờ đông", startTime: "16:00", endTime: "24:00", days: ALL_DAYS, prices: { laptop: "9000", no_laptop: "5000" } }),
  ];
}

/** "7.000" / "7 000" → 7000; không hợp lệ → NaN. */
function parsePrice(value: string): number {
  const digits = value.replace(/[.\s,]/g, "");
  return /^\d+$/.test(digits) ? Number(digits) : Number.NaN;
}

function toMinute(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

/** Kiểm tra từng dòng; việc phủ kín 00:00–24:00 mỗi ngày do API kiểm tra và báo lại. */
function validate(drafts: Draft[]): string | PriceTableRowPayload[] {
  if (drafts.length === 0) return "Bảng giá cần ít nhất một khung giờ.";
  const rows: PriceTableRowPayload[] = [];
  for (const [i, d] of drafts.entries()) {
    const at = `Dòng ${i + 1}`;
    const name = d.name.trim();
    if (!name) return `${at}: nhập tên khung giờ.`;
    if (!isValidTime(d.startTime) || !isValidTime(d.endTime, true)) {
      return `${at}: giờ dạng 24 giờ HH:MM; giờ kết thúc tối đa 24:00.`;
    }
    if (toMinute(d.startTime) >= toMinute(d.endTime)) {
      return `${at}: giờ kết thúc phải sau giờ bắt đầu (khung giờ không vắt qua nửa đêm, hãy tách làm hai).`;
    }
    if (d.days.length === 0) return `${at}: chọn ít nhất một ngày áp dụng.`;
    const laptop = parsePrice(d.prices.laptop);
    const noLaptop = parsePrice(d.prices.no_laptop);
    if ([laptop, noLaptop].some((p) => Number.isNaN(p) || p > MAX_PRICE)) {
      return `${at}: đơn giá là số nguyên từ 0 đến 10.000.000 ₫/giờ.`;
    }
    rows.push({
      name,
      startTime: d.startTime,
      endTime: d.endTime,
      days: [...d.days].sort((a, b) => a - b),
      prices: { laptop, no_laptop: noLaptop },
    });
  }
  return rows;
}

/**
 * Sửa cả bảng giá một chi nhánh (quản lý chi nhánh đó, chủ chuỗi): thêm/sửa/xóa khung giờ, chọn ngày, đặt giá.
 * Lưu là thay cả bảng; bảng phải phủ kín 00:00–24:00 mỗi ngày (API kiểm tra và báo giờ còn hở / chồng nhau).
 */
export function PriceTableEditDialog({
  branchId,
  branchCode,
  rows,
  onClose,
}: {
  branchId: string;
  branchCode: string;
  rows: PriceRow[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Draft[]>(() => rows.map(fromRow));
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (slots: PriceTableRowPayload[]) =>
      apiFetch<PriceTableSlot[]>(`/branches/${branchId}/price-table`, { method: "PUT", body: { slots } }),
    onSuccess: (table) => {
      queryClient.setQueryData(["price-table", branchId], table);
      toast.success(`Đã lưu bảng giá [${branchCode}]`, { description: "Áp dụng ngay cho các lần check-out sau." });
      onClose();
    },
  });

  function update(key: number, change: Partial<Omit<Draft, "key">>) {
    setDrafts((list) => list.map((d) => (d.key === key ? { ...d, ...change } : d)));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = validate(drafts);
    if (typeof result === "string") return setFormError(result);
    setFormError(null);
    save.mutate(result);
  }

  return (
    <Dialog title="Sửa bảng giá" meta={`[${branchCode}]`} onClose={onClose} className="max-w-3xl">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm text-neutral-600">
          Các khung giờ phải phủ kín 00:00–24:00 mỗi ngày và không chồng nhau. Lưu là thay cả bảng, có hiệu lực ngay
          cho mọi lần check-out sau đó, kể cả khách đang ngồi; hóa đơn đã lập giữ giá cũ.
        </p>

        {drafts.length === 0 ? (
          <p className="border border-dashed border-hairline bg-white p-4 text-sm text-neutral-600">
            Chưa có khung giờ nào. Bấm “Dùng mẫu mặc định” hoặc “Thêm khung giờ”.
          </p>
        ) : (
          <ol className="flex flex-col gap-3">
            {drafts.map((d, i) => (
              <li key={d.key} className="flex flex-col gap-3 border border-hairline bg-white p-3 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-neutral-600">Dòng {i + 1}</span>
                  <Button
                    variant="outline"
                    className="h-8 px-3 text-xs"
                    onClick={() => setDrafts((list) => list.filter((x) => x.key !== d.key))}
                    aria-label={`Xóa dòng ${i + 1}`}
                  >
                    Xóa
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                  <Field label="Tên khung giờ" className="col-span-2 sm:col-span-1">
                    <Input value={d.name} onChange={(e) => update(d.key, { name: e.target.value })} maxLength={50} />
                  </Field>
                  <Field label="Từ">
                    <TimeInput value={d.startTime} onValueChange={(v) => update(d.key, { startTime: v })} />
                  </Field>
                  <Field label="Đến" hint="Hết ngày: 24:00">
                    <TimeInput value={d.endTime} onValueChange={(v) => update(d.key, { endTime: v })} />
                  </Field>
                </div>
                <DayPicker days={d.days} onChange={(days) => update(d.key, { days })} />
                <div className="grid grid-cols-2 gap-3">
                  {(Object.keys(SEATING_LABELS) as SeatingType[]).map((type) => (
                    <Field key={type} label={`${SEATING_LABELS[type]} / giờ`} hint="VND">
                      <Input
                        className="font-mono"
                        inputMode="numeric"
                        value={d.prices[type]}
                        onChange={(e) => update(d.key, { prices: { ...d.prices, [type]: e.target.value } })}
                      />
                    </Field>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-9 px-4"
            onClick={() =>
              setDrafts((list) => [
                ...list,
                draft({ name: "", startTime: "", endTime: "", days: ALL_DAYS, prices: { laptop: "", no_laptop: "" } }),
              ])
            }
          >
            Thêm khung giờ
          </Button>
          <Button variant="outline" className="h-9 px-4" onClick={() => setDrafts(defaultTemplate())}>
            Dùng mẫu mặc định
          </Button>
        </div>

        <FormError message={formError ?? (save.isError ? save.error.message : null)} />
        <div className="flex flex-wrap justify-end gap-3 border-t border-hairline pt-4">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Hủy
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Đang lưu..." : "Lưu bảng giá"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Chọn ngày áp dụng: T2 … CN, bấm để bật/tắt. */
function DayPicker({ days, onChange }: { days: number[]; onChange: (days: number[]) => void }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="pb-1 text-sm font-semibold">Ngày áp dụng</legend>
      <div className="flex flex-wrap gap-1.5">
        {ALL_DAYS.map((day) => {
          const on = days.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? days.filter((d) => d !== day) : [...days, day])}
              className={cn(
                "h-9 min-w-11 rounded-full border px-3 font-mono text-xs font-semibold transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
                on ? "border-ink bg-ink text-white" : "border-hairline bg-white text-ink hover:bg-concrete",
              )}
            >
              {DAY_SHORT[day]}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
