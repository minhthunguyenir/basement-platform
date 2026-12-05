"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import type { BookDetail, CopyStatus } from "@/types/books";
import { BookFormModal } from "./BookFormModal";
import { useActiveBranches } from "../branches/useActiveBranches";
import { STATUS_LABELS, canManageBranch, type BookPermissions } from "./permissions";

const FIELD = "h-10 border border-hairline bg-white px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-signal";

interface BookCopiesDrawerProps {
  bookId: string;
  permissions: BookPermissions;
  onClose: () => void;
}

export function BookCopiesDrawer({ bookId, permissions, onClose }: BookCopiesDrawerProps) {
  const queryClient = useQueryClient();
  const { canManage } = permissions;
  const branches = useActiveBranches();
  const allowedBranches = (branches.data ?? []).filter((b) => canManageBranch(permissions, b.id));

  const [filter, setFilter] = useState<string>("all");
  const [editing, setEditing] = useState(false);
  // Danh sách chi nhánh tải bất đồng bộ: chưa chọn thì mặc định chi nhánh đầu tiên được phép.
  const [pickedBranchId, setBranchId] = useState<string>("");
  const branchId = pickedBranchId || allowedBranches[0]?.id || "";
  const [barcode, setBarcode] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const detail = useQuery({
    queryKey: ["book-detail", bookId],
    queryFn: () => apiFetch<BookDetail>(`/books/${bookId}`),
  });

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["book-detail", bookId] });
    await queryClient.invalidateQueries({ queryKey: ["books"] });
  }

  const addCopy = useMutation({
    mutationFn: () =>
      apiFetch<unknown>(`/books/${bookId}/copies`, {
        method: "POST",
        body: { branchId, barcode: barcode.trim(), status: "available" },
      }),
    onSuccess: async () => {
      setBarcode("");
      setActionError(null);
      await refresh();
    },
    onError: (e: Error) => setActionError(e.message),
  });

  const updateCopy = useMutation({
    mutationFn: (v: { id: string; status: CopyStatus }) =>
      apiFetch<unknown>(`/books/copies/${v.id}`, { method: "PATCH", body: { status: v.status } }),
    onSuccess: async () => {
      setActionError(null);
      await refresh();
    },
    onError: (e: Error) => setActionError(e.message),
  });

  const removeCopy = useMutation({
    mutationFn: (id: string) => apiFetch<unknown>(`/books/copies/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setActionError(null);
      await refresh();
    },
    onError: (e: Error) => setActionError(e.message),
  });

  function submitCopy(event: FormEvent) {
    event.preventDefault();
    if (barcode.trim().length < 3) return setActionError("Barcode phải có ít nhất 3 ký tự.");
    addCopy.mutate();
  }

  const book = detail.data;
  const copies = (book?.book_copies ?? []).filter((c) => filter === "all" || c.branches.code === filter);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40" role="dialog" aria-modal="true">
      <button type="button" aria-label="Đóng" className="flex-1 cursor-default" onClick={onClose} />
      <aside className="flex h-full w-full max-w-2xl flex-col gap-5 overflow-y-auto border-l border-hairline bg-blueprint p-6">
        <div className="flex items-baseline justify-between border-b border-hairline pb-3">
          <span className="font-mono text-xs text-neutral-600">/ Bản sao vật lý</span>
          <Button variant="outline" className="h-9 px-4" onClick={onClose}>
            Đóng
          </Button>
        </div>

        {detail.isPending && <Skeleton className="h-32 w-full" />}
        {detail.isError && (
          <p role="alert" className="text-sm text-signal">
            {detail.error.message}
          </p>
        )}

        {book && (
          <>
            <section className="flex flex-col gap-2 border border-hairline bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-xl font-bold">{book.title}</h2>
                {canManage && (
                  <Button variant="outline" className="h-9 shrink-0 px-4" onClick={() => setEditing(true)}>
                    Sửa đầu sách
                  </Button>
                )}
              </div>
              <p className="text-sm text-neutral-600">{book.authors}</p>
              <p className="font-mono text-xs text-neutral-600">
                {book.language === "vi" ? "Tiếng Việt" : "Tiếng Anh"} · ISBN: {book.isbn ?? "—"}
              </p>
              <ul className="flex flex-wrap gap-2">
                {book.categories.map((c) => (
                  <li key={c} className="rounded-full border border-hairline bg-concrete px-2 py-0.5 text-xs">
                    {c}
                  </li>
                ))}
              </ul>
              <p className="text-sm">{book.description}</p>
            </section>

            {canManage && (
              <form onSubmit={submitCopy} className="flex flex-col gap-2 border border-hairline bg-concrete p-4">
                <p className="font-mono text-xs text-neutral-600">/ Thêm bản sao mới</p>
                <div className="flex flex-wrap gap-2">
                  <select className={FIELD} value={branchId} onChange={(e) => setBranchId(e.target.value)} aria-label="Chi nhánh">
                    {allowedBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} - {b.name}
                      </option>
                    ))}
                  </select>
                  <input
                    className={`${FIELD} min-w-40 flex-1 font-mono`}
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="Barcode"
                    maxLength={64}
                  />
                  <Button type="submit" className="h-10" disabled={addCopy.isPending || !branchId}>
                    {addCopy.isPending ? "Đang thêm..." : "Thêm bản sao"}
                  </Button>
                </div>
              </form>
            )}

            {actionError && (
              <p role="alert" className="text-sm text-signal">
                {actionError}
              </p>
            )}

            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                {[{ code: "all", label: "Tất cả" }, ...(branches.data ?? []).map((b) => ({ code: b.code, label: b.code }))].map((f) => (
                  <button
                    key={f.code}
                    type="button"
                    onClick={() => setFilter(f.code)}
                    className={`rounded-full border px-3 py-1 font-mono text-xs ${
                      filter === f.code ? "border-ink bg-ink text-white" : "border-hairline bg-white hover:bg-concrete"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto border border-hairline bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="bg-concrete font-mono text-xs text-neutral-600">
                    <tr>
                      <th className="px-3 py-2">Barcode</th>
                      <th className="px-3 py-2">Chi nhánh</th>
                      <th className="px-3 py-2">Trạng thái</th>
                      {canManage && <th className="px-3 py-2">Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {copies.length === 0 && (
                      <tr>
                        <td colSpan={canManage ? 4 : 3} className="px-3 py-4 text-center text-neutral-600">
                          Chưa có bản sao nào.
                        </td>
                      </tr>
                    )}
                    {copies.map((copy) => {
                      const mine = canManageBranch(permissions, copy.branch_id);
                      const locked = copy.status === "on_loan";
                      return (
                        <tr key={copy.id} className="border-t border-hairline">
                          <td className="px-3 py-2 font-mono">{copy.barcode}</td>
                          <td className="px-3 py-2">{copy.branches.code}</td>
                          <td className="px-3 py-2">
                            {canManage && mine && !locked ? (
                              <select
                                className={FIELD}
                                value={copy.status}
                                disabled={updateCopy.isPending}
                                onChange={(e) => updateCopy.mutate({ id: copy.id, status: e.target.value as CopyStatus })}
                                aria-label="Trạng thái"
                              >
                                {(["available", "damaged", "lost"] as const).map((s) => (
                                  <option key={s} value={s}>
                                    {STATUS_LABELS[s]}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className={copy.status === "available" ? "" : "text-signal"}>{STATUS_LABELS[copy.status]}</span>
                            )}
                          </td>
                          {canManage && (
                            <td className="px-3 py-2">
                              {!mine ? (
                                <span className="font-mono text-xs text-neutral-600">Khác chi nhánh</span>
                              ) : locked ? (
                                <span className="font-mono text-xs text-neutral-600">Đang mượn</span>
                              ) : (
                                <Button
                                  variant="outline"
                                  className="h-8 px-3 text-xs text-signal"
                                  disabled={removeCopy.isPending}
                                  onClick={() => {
                                    if (window.confirm(`Xóa bản sao ${copy.barcode}?`)) removeCopy.mutate(copy.id);
                                  }}
                                >
                                  Xóa
                                </Button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </aside>
      {editing && book && <BookFormModal book={book} onClose={() => setEditing(false)} />}
    </div>
  );
}
