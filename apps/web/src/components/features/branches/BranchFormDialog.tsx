"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TimeInput, isValidTime } from "@/components/ui/time-input";
import { apiFetch } from "@/lib/api-client";
import type { Branch, BranchPayload, CreateBranchPayload } from "@/types/branches";
import { ALL_DAY_HOURS, isAllDay } from "./format";

/** Ô nhập số nguyên không âm; chuỗi rỗng = chưa nhập. */
function toInt(value: string): number | undefined {
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  const n = Number(trimmed);
  return Number.isInteger(n) ? n : Number.NaN;
}

/** Có `branch` = sửa (không đổi mã), không có = thêm mới (chỉ chủ chuỗi). */
export function BranchFormDialog({ branch, onClose }: { branch?: Branch; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [name, setName] = useState(branch?.name ?? "");
  const [address, setAddress] = useState(branch?.address ?? "");
  const [capacity, setCapacity] = useState(branch ? String(branch.capacity) : "");
  // Chi nhánh mới mặc định mở 24/24 (như các chi nhánh hiện có).
  const [allDay, setAllDay] = useState(branch ? isAllDay(branch.openingHours) : true);
  const [open, setOpen] = useState(branch && !isAllDay(branch.openingHours) ? (branch.openingHours?.open ?? "") : "07:00");
  const [close, setClose] = useState(branch && !isAllDay(branch.openingHours) ? (branch.openingHours?.close ?? "") : "23:00");
  const [lateFee, setLateFee] = useState(String(branch?.lateFeePerDay ?? 0));
  const [deposit, setDeposit] = useState(String(branch?.defaultDepositAmount ?? 0));
  const [formError, setFormError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (payload: BranchPayload | CreateBranchPayload) =>
      branch
        ? apiFetch<Branch>(`/branches/${branch.id}`, { method: "PATCH", body: payload })
        : apiFetch<Branch>("/branches", { method: "POST", body: payload }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["branches"] });
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const cap = toInt(capacity);
    const fee = toInt(lateFee) ?? 0;
    const dep = toInt(deposit) ?? 0;
    if (!branch && !/^[A-Za-z0-9]{2,20}$/.test(code.trim())) {
      return setFormError("Mã chi nhánh gồm 2–20 chữ cái hoặc chữ số, không dấu, không khoảng trắng.");
    }
    if (!name.trim()) return setFormError("Nhập tên chi nhánh.");
    if (cap === undefined || Number.isNaN(cap) || cap < 1) return setFormError("Sức chứa phải là số nguyên lớn hơn 0.");
    if (Number.isNaN(fee) || fee < 0 || Number.isNaN(dep) || dep < 0) {
      return setFormError("Phí trễ hạn và tiền cọc phải là số nguyên không âm (VND).");
    }
    if (!allDay) {
      if ((open === "") !== (close === "")) return setFormError("Nhập đủ giờ mở và giờ đóng cửa, hoặc bỏ trống cả hai.");
      if (open && (!isValidTime(open) || !isValidTime(close, true))) {
        return setFormError("Giờ mở và đóng cửa dạng 24 giờ HH:MM, ví dụ 07:00 và 23:00.");
      }
      if (open && open === close) return setFormError("Giờ mở và giờ đóng cửa phải khác nhau.");
    }
    setFormError(null);
    const payload: BranchPayload = {
      name: name.trim(),
      address: address.trim() || null,
      capacity: cap,
      openingHours: allDay ? ALL_DAY_HOURS : open && close ? { open, close } : null,
      lateFeePerDay: fee,
      defaultDepositAmount: dep,
    };
    mutation.mutate(branch ? payload : { ...payload, code: code.trim().toUpperCase(), name: name.trim(), capacity: cap });
  }

  return (
    <Dialog
      title={branch ? `Sửa chi nhánh ${branch.code}` : "Thêm chi nhánh"}
      onClose={onClose}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        {!branch && (
          <Field label="Mã chi nhánh" required hint="Ví dụ HUE. Dùng trong đường dẫn ?branch=, không đổi được sau khi tạo.">
            <Input className="font-mono uppercase" value={code} onChange={(e) => setCode(e.target.value)} maxLength={20} />
          </Field>
        )}
        <Field label="Tên chi nhánh" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Địa chỉ">
          <Input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={500} />
        </Field>
        <Field label="Sức chứa" required hint="Số chỗ ngồi" className="sm:max-w-[calc(50%-0.5rem)]">
          <Input className="font-mono" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
        </Field>
        <fieldset className="flex flex-col gap-3">
          <legend className="pb-1 text-sm font-semibold">Giờ mở cửa</legend>
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-ink" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            Mở cửa 24/24
          </label>
          {!allDay && (
            <div className="grid grid-cols-2 gap-4">
              <Field label="Mở lúc">
                <TimeInput value={open} onValueChange={setOpen} />
              </Field>
              <Field label="Đóng lúc" hint="Đóng qua nửa đêm: vd. mở 18:00, đóng 02:00 sáng hôm sau.">
                <TimeInput value={close} onValueChange={setClose} />
              </Field>
            </div>
          )}
        </fieldset>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Phí trễ hạn mượn sách / ngày" hint="VND">
            <Input className="font-mono" inputMode="numeric" value={lateFee} onChange={(e) => setLateFee(e.target.value)} />
          </Field>
          <Field label="Tiền cọc mượn sách mặc định" hint="VND">
            <Input className="font-mono" inputMode="numeric" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
          </Field>
        </div>
        <FormError message={formError ?? (mutation.isError ? mutation.error.message : null)} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? "Đang lưu..." : "Lưu"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
