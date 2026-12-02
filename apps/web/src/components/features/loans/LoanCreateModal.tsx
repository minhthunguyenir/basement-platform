"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import type { BookDetail } from "@/types/books";
import type { ActiveSessionOption, AvailableCopyOption, LoanType, MemberOption } from "@/types/loans";
import { SEATING_TYPE_LABELS, formatDateTime } from "./format";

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

export function LoanCreateModal({
  initialBookId,
  onClose,
}: {
  initialBookId?: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [memberInput, setMemberInput] = useState("");
  const [member, setMember] = useState<MemberOption | null>(null);
  const [bookFilterId, setBookFilterId] = useState<string | null>(initialBookId ?? null);
  const [copyInput, setCopyInput] = useState("");
  const [copy, setCopy] = useState<AvailableCopyOption | null>(null);
  const [dueDate, setDueDate] = useState(() => getDefaultDates().defaultDueDate);
  const [minDueDate] = useState(() => getDefaultDates().minDueDate);
  const [deposit, setDeposit] = useState("");
  const [loanType, setLoanType] = useState<LoanType>("take_home");
  const inPlace = loanType === "in_place";
  const [formError, setFormError] = useState<string | null>(null);

  const memberQ = useDebounced(memberInput.trim());
  const copyQ = useDebounced(copyInput.trim());

  const members = useQuery({
    queryKey: ["loan-members", memberQ],
    queryFn: () => apiFetch<MemberOption[]>(`/book-loans/members?search=${encodeURIComponent(memberQ)}`),
    enabled: !member && memberQ.length > 0,
  });

  // Khi mở từ /loans?bookId=..., tải chi tiết đầu sách và lọc sẵn các bản sao khả dụng.
  const preselectedBook = useQuery({
    queryKey: ["book-detail", bookFilterId],
    queryFn: () => apiFetch<BookDetail>(`/books/${bookFilterId}`),
    enabled: !copy && Boolean(bookFilterId),
  });

  const copies = useQuery({
    queryKey: ["available-copies", copyQ],
    queryFn: () => apiFetch<AvailableCopyOption[]>(`/book-loans/available-copies?q=${encodeURIComponent(copyQ)}&limit=20`),
    enabled: !copy && !bookFilterId,
    // Giữ kết quả cũ trong lúc tải kết quả mới để danh sách không nhấp nháy khi gõ.
    placeholderData: keepPreviousData,
  });

  const preselectedCopies: AvailableCopyOption[] | undefined = preselectedBook.data
    ? preselectedBook.data.book_copies
        .filter((c) => c.status === "available")
        .map((c) => ({
          id: c.id,
          barcode: c.barcode,
          branches: c.branches,
          books: {
            title: preselectedBook.data.title,
            authors: preselectedBook.data.authors ?? "",
          },
        }))
        .filter((c) => {
          const q = copyInput.trim().toLowerCase();
          if (!q) return true;
          return (
            c.barcode.toLowerCase().includes(q) ||
            c.branches.code.toLowerCase().includes(q) ||
            c.branches.name.toLowerCase().includes(q)
          );
        })
    : undefined;

  const displayedCopies = bookFilterId ? preselectedCopies : copies.data;
  const isCopiesFetching = bookFilterId ? preselectedBook.isFetching : copies.isFetching;
  const copiesError = bookFilterId ? preselectedBook.error : copies.error;

  // Đọc tại chỗ: cần phiên ngồi đang mở của độc giả tại đúng chi nhánh của bản sao.
  const sessions = useQuery({
    queryKey: ["loan-active-sessions", member?.id, copy?.branches.id],
    queryFn: () =>
      apiFetch<ActiveSessionOption[]>(`/book-loans/active-sessions?userId=${member?.id}&branchId=${copy?.branches.id}`),
    enabled: inPlace && !!member && !!copy,
  });
  const session = sessions.data?.[0] ?? null;

  const create = useMutation({
    mutationFn: (body: {
      userId: string;
      bookCopyId: string;
      loanType: LoanType;
      seatSessionId?: string;
      dueAt?: string;
      depositAmount?: number;
    }) =>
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
    if (inPlace) {
      // Đọc tại chỗ: không cọc, hạn trả mặc định hết ngày (server tự đặt).
      if (!session) return setFormError("Khách hàng chưa có phiên ngồi đang hoạt động tại chi nhánh này để mượn đọc tại chỗ.");
      setFormError(null);
      create.mutate({ userId: member.id, bookCopyId: copy.id, loanType, seatSessionId: session.id, depositAmount: 0 });
      return;
    }
    // Hạn trả: hết ngày được chọn (23:59 giờ địa phương).
    const due = new Date(`${dueDate}T23:59:00`);
    if (Number.isNaN(due.getTime()) || due.getTime() <= Date.now()) return setFormError("Hạn trả phải sau hôm nay.");
    const depositAmount = deposit.trim() === "" ? undefined : Number(deposit);
    if (depositAmount !== undefined && (!Number.isInteger(depositAmount) || depositAmount < 0)) {
      return setFormError("Tiền cọc phải là số nguyên không âm.");
    }
    setFormError(null);
    create.mutate({ userId: member.id, bookCopyId: copy.id, loanType, dueAt: due.toISOString(), depositAmount });
  }

  const error = formError ?? (create.isError ? create.error.message : null);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="flex max-h-full w-full max-w-xl flex-col gap-4 overflow-y-auto border border-hairline bg-blueprint p-6">
        <div className="flex items-baseline justify-between border-b border-hairline pb-3">
          <h2 className="text-lg font-bold">Lập phiếu mượn</h2>
          <span className="font-mono text-xs text-neutral-600">/ POST book-loans</span>
        </div>

        <fieldset className="flex flex-col gap-1 text-sm font-semibold">
          <legend className="mb-1">Hình thức mượn *</legend>
          <div className="flex gap-2 font-normal">
            {(["take_home", "in_place"] as const).map((type) => (
              <label
                key={type}
                className={`flex-1 cursor-pointer border px-3 py-2 text-center ${loanType === type ? "border-ink bg-ink text-white" : "border-hairline bg-white"}`}
              >
                <input type="radio" name="loanType" className="sr-only" checked={loanType === type} onChange={() => setLoanType(type)} />
                {type === "take_home" ? "Mang về" : "Đọc tại chỗ"}
              </label>
            ))}
          </div>
        </fieldset>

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
              {bookFilterId && (
                <div className="flex flex-wrap items-center justify-between gap-2 border border-hairline bg-concrete px-3 py-1.5 text-xs font-normal">
                  <span>
                    Đang lọc bản sao khả dụng của:{" "}
                    <strong className="text-ink">{preselectedBook.data?.title ?? "đầu sách đã chọn"}</strong>
                  </span>
                  <button
                    type="button"
                    className="text-signal underline"
                    onClick={() => {
                      setBookFilterId(null);
                      setCopyInput("");
                    }}
                  >
                    Tìm sách khác
                  </button>
                </div>
              )}
              <input
                className={`${FIELD} font-mono`}
                value={copyInput}
                onChange={(e) => setCopyInput(e.target.value)}
                placeholder={
                  bookFilterId ? "Lọc theo mã vạch hoặc chi nhánh..." : "Nhập mã vạch, tên sách hoặc tác giả..."
                }
              />
              {(isCopiesFetching || copiesError) && (
                <p
                  className={`px-1 text-xs font-normal ${copiesError ? "text-signal" : "text-neutral-600"}`}
                  role={copiesError ? "alert" : "status"}
                >
                  {copiesError ? `Không tải được bản sao: ${copiesError.message}` : "Đang tìm bản sao..."}
                </p>
              )}
              {displayedCopies && (
                <ul className="max-h-48 overflow-y-auto border border-hairline bg-white font-normal">
                  {displayedCopies.length === 0 && !isCopiesFetching && (
                    <li className="px-3 py-2 text-neutral-600">
                      {bookFilterId
                        ? "Đầu sách này hiện không còn bản sao khả dụng."
                        : "Không tìm thấy bản sao khả dụng phù hợp"}
                    </li>
                  )}
                  {displayedCopies.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className="w-full px-3 py-2 text-left hover:bg-concrete"
                        onClick={() => setCopy(c)}
                      >
                        <span className="font-mono text-xs">{c.barcode}</span> · {c.books.title}{" "}
                        <span className="font-mono text-xs text-neutral-600">
                          ({c.branches.code} - {c.branches.name})
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        {inPlace ? (
          <div className="flex flex-col gap-1 border border-hairline bg-white px-3 py-2 text-sm">
            {!member || !copy ? (
              <span className="text-neutral-600">Chọn độc giả và bản sao để kiểm tra phiên ngồi đang mở tại chi nhánh của sách.</span>
            ) : sessions.isPending ? (
              <span className="text-neutral-600">Đang kiểm tra phiên ngồi...</span>
            ) : sessions.isError ? (
              <span className="text-signal">Không tải được phiên ngồi: {sessions.error.message}</span>
            ) : session ? (
              <span>
                Phiên ngồi đang mở tại <strong>{session.branch.code}</strong>: {SEATING_TYPE_LABELS[session.seatingType]}, vào lúc{" "}
                <span className="font-mono text-xs">{formatDateTime(session.startedAt)}</span>
              </span>
            ) : (
              <span role="alert" className="text-signal">
                Khách hàng chưa có phiên ngồi đang hoạt động tại chi nhánh này để mượn đọc tại chỗ.
              </span>
            )}
            <span className="text-xs text-neutral-600">Tiền cọc: 0₫ · Hạn trả: hết ngày hôm nay.</span>
          </div>
        ) : (
          <>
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

          </>
        )}

        {error && (
          <p role="alert" className="text-sm text-signal">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={create.isPending}>
            Hủy
          </Button>
          <Button type="submit" disabled={create.isPending || (inPlace && !!member && !!copy && !session)}>
            {create.isPending ? "Đang lưu..." : "Xác nhận cho mượn"}
          </Button>
        </div>
      </form>
    </div>
  );
}
