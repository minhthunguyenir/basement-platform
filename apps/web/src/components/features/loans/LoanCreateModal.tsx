"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import type { AvailableCopyOption, MemberOption } from "@/types/loans";

const FIELD = "h-11 w-full border border-hairline bg-white px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-signal";

function toDateInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function getDefaultDates(): { defaultDueDate: string; minDueDate: string } {
  const now = Date.now();
  return {
    defaultDueDate: toDateInput(new Date(now + 7 * 86_400_000)),
    minDueDate: toDateInput(new Date(now + 86_400_000)),
  };
}

function useDebounced(value: string, ms = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

export function LoanCreateModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [memberInput, setMemberInput] = useState("");
  const [member, setMember] = useState<MemberOption | null>(null);
  const [copyInput, setCopyInput] = useState("");
  const [copy, setCopy] = useState<AvailableCopyOption | null>(null);
  const [dueDate, setDueDate] = useState(() => getDefaultDates().defaultDueDate);
  const [minDueDate] = useState(() => getDefaultDates().minDueDate);
  const [deposit, setDeposit] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const memberQ = useDebounced(memberInput.trim());
  const copyQ = useDebounced(copyInput.trim());

  const members = useQuery({
    queryKey: ["loan-members", memberQ],
    queryFn: () => apiFetch<MemberOption[]>(`/book-loans/members?search=${encodeURIComponent(memberQ)}`),
    enabled: !member && memberQ.length > 0,
  });
  const copies = useQuery({
    queryKey: ["loan-available-copies", copyQ],
    queryFn: () => apiFetch<AvailableCopyOption[]>(`/book-loans/available-copies?search=${encodeURIComponent(copyQ)}`),
    enabled: !copy,
  });

  const create = useMutation({
    mutationFn: (body: { userId: string; bookCopyId: string; dueAt: string; depositAmount?: number }) =>
      apiFetch<unknown>("/book-loans", { method: "POST", body }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["loans"] });
      await queryClient.invalidateQueries({ queryKey: ["books"] });
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!member) return setFormError("Hãy chọn độc giả từ danh sách gợi ý.");
    if (!copy) return setFormError("Hãy chọn bản sao sách (mã vạch) đang sẵn sàng.");
    // Hạn trả: hết ngày được chọn (23:59 giờ địa phương).
    const due = new Date(`${dueDate}T23:59:00`);
    if (Number.isNaN(due.getTime()) || due.getTime() <= Date.now()) return setFormError("Hạn trả phải sau hôm nay.");
    const depositAmount = deposit.trim() === "" ? undefined : Number(deposit);
    if (depositAmount !== undefined && (!Number.isInteger(depositAmount) || depositAmount < 0)) {
      return setFormError("Tiền cọc phải là số nguyên không âm.");
    }
    setFormError(null);
    create.mutate({ userId: member.id, bookCopyId: copy.id, dueAt: due.toISOString(), depositAmount });
  }

  const error = formError ?? (create.isError ? create.error.message : null);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="flex max-h-full w-full max-w-xl flex-col gap-4 overflow-y-auto border border-hairline bg-blueprint p-6">
        <div className="flex items-baseline justify-between border-b border-hairline pb-3">
          <h2 className="text-lg font-bold">Lập phiếu mượn</h2>
          <span className="font-mono text-xs text-neutral-600">/ POST book-loans</span>
        </div>

        <div className="flex flex-col gap-1 text-sm font-semibold">
          Độc giả *
          {member ? (
            <div className="flex items-center justify-between border border-hairline bg-white px-3 py-2 font-normal">
              <span>
                {member.full_name ?? "(chưa đặt tên)"} · <span className="font-mono text-xs">{member.email ?? member.member_code}</span>
              </span>
              <button type="button" className="text-signal underline" onClick={() => setMember(null)}>
                Đổi
              </button>
            </div>
          ) : (
            <>
              <input className={FIELD} value={memberInput} onChange={(e) => setMemberInput(e.target.value)} placeholder="Nhập email, tên hoặc mã thành viên..." />
              {members.isSuccess && (
                <ul className="border border-hairline bg-white font-normal">
                  {members.data.length === 0 && <li className="px-3 py-2 text-neutral-600">Không tìm thấy thành viên.</li>}
                  {members.data.map((m) => (
                    <li key={m.id}>
                      <button type="button" className="w-full px-3 py-2 text-left hover:bg-concrete" onClick={() => setMember(m)}>
                        {m.full_name ?? "(chưa đặt tên)"} · <span className="font-mono text-xs">{m.email ?? m.member_code}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col gap-1 text-sm font-semibold">
          Bản sao sách (mã vạch) *
          {copy ? (
            <div className="flex items-center justify-between border border-hairline bg-white px-3 py-2 font-normal">
              <span>
                <span className="font-mono text-xs">{copy.barcode}</span> · {copy.books.title} · {copy.branches.code}
              </span>
              <button type="button" className="text-signal underline" onClick={() => setCopy(null)}>
                Đổi
              </button>
            </div>
          ) : (
            <>
              <input className={`${FIELD} font-mono`} value={copyInput} onChange={(e) => setCopyInput(e.target.value)} placeholder="Nhập mã vạch hoặc tên sách..." />
              {copies.isSuccess && (
                <ul className="max-h-48 overflow-y-auto border border-hairline bg-white font-normal">
                  {copies.data.length === 0 && <li className="px-3 py-2 text-neutral-600">Không có bản sao sẵn sàng phù hợp.</li>}
                  {copies.data.map((c) => (
                    <li key={c.id}>
                      <button type="button" className="w-full px-3 py-2 text-left hover:bg-concrete" onClick={() => setCopy(c)}>
                        <span className="font-mono text-xs">{c.barcode}</span> · {c.books.title}{" "}
                        <span className="font-mono text-xs text-neutral-600">({c.branches.code})</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <label className="flex flex-col gap-1 text-sm font-semibold">
          Hạn trả *
          <input type="date" className={FIELD} value={dueDate} min={minDueDate} onChange={(e) => setDueDate(e.target.value)} />
          <span className="text-xs font-normal text-neutral-600">Mặc định 7 ngày; tối đa 28 ngày; mỗi độc giả mượn tối đa 3 cuốn chưa trả.</span>
        </label>

        <label className="flex flex-col gap-1 text-sm font-semibold">
          Tiền cọc (VND)
          <input className={`${FIELD} font-mono`} type="number" min={0} step={1000} value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="Để trống = mức cọc mặc định của chi nhánh" />
          <span className="text-xs font-normal text-neutral-600">Tiền phạt khi trả sách được trừ vào tiền cọc nên không thể vượt quá mức này.</span>
        </label>

        {error && (
          <p role="alert" className="text-sm text-signal">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={create.isPending}>
            Hủy
          </Button>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? "Đang lưu..." : "Xác nhận cho mượn"}
          </Button>
        </div>
      </form>
    </div>
  );
}
