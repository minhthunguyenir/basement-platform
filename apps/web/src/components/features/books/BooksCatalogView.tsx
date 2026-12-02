"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { readToken, useAuthToken } from "@/lib/auth-token";
import type { CurrentUser } from "@/types/auth";
import type { BookListItem, ListBooksResponse } from "@/types/books";
import { BookCopiesDrawer } from "./BookCopiesDrawer";
import { BookFormModal } from "./BookFormModal";
import { BRANCHES, STANDARD_CATEGORIES, canModifyBook, getBookPermissions } from "./permissions";

const LIMIT = 20;
const FIELD = "h-10 border border-hairline bg-white px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-signal";

export function BooksCatalogView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const token = useAuthToken();

  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [branchId, setBranchId] = useState("");
  const [language, setLanguage] = useState("");
  const [category, setCategory] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [drawerBookId, setDrawerBookId] = useState<string | null>(null);
  const [formBook, setFormBook] = useState<BookListItem | "new" | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!readToken()) router.replace("/login");
  }, [token, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const me = useQuery({
    queryKey: ["auth", "me", token],
    queryFn: () => apiFetch<CurrentUser>("/auth/me"),
    enabled: token !== null,
  });
  const permissions = getBookPermissions(me.data);
  const { canManage } = permissions;

  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (q) params.set("q", q);
  if (branchId) params.set("branchId", branchId);
  if (language) params.set("language", language);
  if (category) params.set("category", category);
  if (availableOnly) params.set("availableOnly", "true");

  const books = useQuery({
    queryKey: ["books", { q, branchId, language, category, availableOnly, page }],
    queryFn: () => apiFetch<ListBooksResponse>(`/books?${params.toString()}`),
    enabled: token !== null,
  });

  const removeBook = useMutation({
    mutationFn: (id: string) => apiFetch<unknown>(`/books/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setDeleteError(null);
      await queryClient.invalidateQueries({ queryKey: ["books"] });
    },
    onError: (e: Error) => setDeleteError(e.message),
  });

  function resetFilters() {
    setSearchInput("");
    setQ("");
    setBranchId("");
    setLanguage("");
    setCategory("");
    setAvailableOnly(false);
    setPage(1);
  }

  function pickCategory(tag: string) {
    setCategory(tag);
    setPage(1);
  }

  const items = books.data?.data ?? [];
  const meta = books.data?.meta;

  // Thể loại chuẩn + thể loại có trong dữ liệu đang tải + thể loại đang chọn.
  const categoryOptions = Array.from(
    new Set<string>([...STANDARD_CATEGORIES, ...items.flatMap((b) => b.categories), ...(category ? [category] : [])]),
  ).sort((a, b) => a.localeCompare(b, "vi"));

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="font-mono text-xs text-neutral-600">/ Thư viện</p>
          <h1 className="text-2xl font-bold">Danh mục đầu sách</h1>
        </div>
        {canManage && <Button onClick={() => setFormBook("new")}>+ Thêm đầu sách</Button>}
      </div>

      <div className="flex flex-wrap items-center gap-3 border border-hairline bg-concrete p-4">
        <input
          className={`${FIELD} min-w-56 flex-1`}
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Tìm theo tên, tác giả, ISBN, mô tả..."
          aria-label="Tìm kiếm"
        />
        <select
          className={FIELD}
          value={branchId}
          onChange={(e) => {
            setBranchId(e.target.value);
            setPage(1);
          }}
          aria-label="Chi nhánh"
        >
          <option value="">Mọi chi nhánh</option>
          {BRANCHES.map((b) => (
            <option key={b.id} value={b.id}>
              {b.code} - {b.name}
            </option>
          ))}
        </select>
        <select
          className={FIELD}
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value);
            setPage(1);
          }}
          aria-label="Ngôn ngữ"
        >
          <option value="">Mọi ngôn ngữ</option>
          <option value="vi">Tiếng Việt</option>
          <option value="en">Tiếng Anh</option>
        </select>
        <select className={FIELD} value={category} onChange={(e) => pickCategory(e.target.value)} aria-label="Thể loại">
          <option value="">Mọi thể loại</option>
          {categoryOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(e) => {
              setAvailableOnly(e.target.checked);
              setPage(1);
            }}
          />
          Chỉ sách còn sẵn
        </label>
        <Button variant="outline" className="h-10 px-4" onClick={resetFilters}>
          Đặt lại bộ lọc
        </Button>
        {category && (
          <p className="w-full text-sm">
            Thể loại: <span className="rounded-full border border-hairline bg-white px-2 py-0.5">{category}</span>{" "}
            <button type="button" className="text-signal underline" onClick={() => pickCategory("")}>
              Bỏ lọc
            </button>
          </p>
        )}
      </div>

      {deleteError && (
        <p role="alert" className="border border-signal bg-white p-3 text-sm text-signal">
          {deleteError}
        </p>
      )}
      {books.isError && (
        <p role="alert" className="text-sm text-signal">
          {books.error.message}
        </p>
      )}

      <div className="overflow-x-auto border border-hairline bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-concrete font-mono text-xs text-neutral-600">
            <tr>
              <th className="px-3 py-2">Đầu sách</th>
              <th className="px-3 py-2">Ngôn ngữ / ISBN</th>
              <th className="px-3 py-2">Thể loại</th>
              <th className="px-3 py-2">Tồn kho</th>
              <th className="px-3 py-2">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {books.isPending && (
              <tr>
                <td colSpan={5} className="p-3">
                  <Skeleton className="h-16 w-full" />
                </td>
              </tr>
            )}
            {books.isSuccess && items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-neutral-600">
                  Không tìm thấy đầu sách nào.
                </td>
              </tr>
            )}
            {items.map((book) => (
              <tr key={book.id} className="border-t border-hairline align-top">
                <td className="max-w-sm px-3 py-3">
                  <button type="button" className="text-left font-semibold hover:underline" onClick={() => setDrawerBookId(book.id)}>
                    {book.title}
                  </button>
                  <p className="text-neutral-600">{book.authors}</p>
                  <p className="text-xs text-neutral-600">
                    {book.description.length > 100 ? `${book.description.slice(0, 100)}...` : book.description}
                  </p>
                </td>
                <td className="px-3 py-3 font-mono text-xs">
                  <p>{book.language === "vi" ? "Tiếng Việt" : "Tiếng Anh"}</p>
                  <p className="text-neutral-600">{book.isbn ?? "—"}</p>
                </td>
                <td className="px-3 py-3">
                  <ul className="flex flex-wrap gap-1">
                    {book.categories.map((tag) => (
                      <li key={tag}>
                        <button
                          type="button"
                          onClick={() => pickCategory(tag)}
                          className={`rounded-full border px-2 py-0.5 text-xs ${
                            category === tag ? "border-ink bg-ink text-white" : "border-hairline bg-concrete hover:bg-white"
                          }`}
                        >
                          {tag}
                        </button>
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="px-3 py-3">
                  <p className="font-mono font-semibold">
                    {book.availableCopies}/{book.totalCopies}
                  </p>
                  <ul className="mt-1 flex flex-wrap gap-1">
                    {book.branches.map((b) => (
                      <li key={b.branchId} className="border border-hairline bg-concrete px-1.5 py-0.5 font-mono text-xs">
                        {b.branchCode}: {b.available}/{b.total}
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" className="h-8 px-3 text-xs" onClick={() => setDrawerBookId(book.id)}>
                      Bản sao
                    </Button>
                    {canModifyBook(permissions, book.branches.map((b) => b.branchId)) && (
                      <>
                        <Button variant="outline" className="h-8 px-3 text-xs" onClick={() => setFormBook(book)}>
                          Sửa
                        </Button>
                        <Button
                          variant="outline"
                          className="h-8 px-3 text-xs text-signal"
                          disabled={removeBook.isPending}
                          onClick={() => {
                            if (window.confirm(`Xóa đầu sách "${book.title}" cùng toàn bộ bản sao?`)) {
                              setDeleteError(null);
                              removeBook.mutate(book.id);
                            }
                          }}
                        >
                          Xóa
                        </Button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {meta && (
        <div className="flex items-center justify-between text-sm">
          <span className="font-mono text-xs text-neutral-600">
            {meta.total} đầu sách · Trang {meta.page}/{Math.max(meta.totalPages, 1)}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" className="h-9 px-4" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              ← Trước
            </Button>
            <Button variant="outline" className="h-9 px-4" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>
              Sau →
            </Button>
          </div>
        </div>
      )}

      {drawerBookId && <BookCopiesDrawer bookId={drawerBookId} permissions={permissions} onClose={() => setDrawerBookId(null)} />}
      {formBook && <BookFormModal book={formBook === "new" ? undefined : formBook} onClose={() => setFormBook(null)} />}
    </section>
  );
}
