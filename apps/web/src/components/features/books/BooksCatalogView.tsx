"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { readToken, useAuthToken } from "@/lib/auth-token";
import type { CurrentUser } from "@/types/auth";
import {
  formatBookLanguage,
  type AiSearchMode,
  type AiSearchResponse,
  type BookListItem,
  type ListBooksResponse,
} from "@/types/books";
import { AiSearchResults } from "./AiSearchResults";
import { BookCopiesDrawer } from "./BookCopiesDrawer";
import { BookFormModal } from "./BookFormModal";
import { useActiveBranches } from "../branches/useActiveBranches";
import { STANDARD_CATEGORIES, canModifyBook, getBookPermissions } from "./permissions";

const LIMIT = 20;
const AI_SEARCH_LIMIT = 20;
const FIELD =
  "h-10 border border-hairline bg-white px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-signal";

const QUICK_SUGGESTIONS = [
  "Thiết kế hệ thống phân tán",
  "Tâm lý học giao tiếp",
  "Ngữ pháp tiếng Nhật N3",
  "Clean architecture software design",
] as const;

const SEARCH_MODES: ReadonlyArray<{ value: AiSearchMode; label: string; title: string }> = [
  { value: "hybrid", label: "Hybrid AI", title: "Kết hợp từ khóa (FTS + trigram) và ngữ nghĩa vector bằng RRF" },
  { value: "lexical", label: "Từ khóa", title: "Chỉ tìm kiếm theo từ khóa và độ tương đồng chuỗi" },
  { value: "vector", label: "Ngữ nghĩa", title: "Chỉ tìm kiếm theo độ gần vector ngữ nghĩa AI" },
];

export function BooksCatalogView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const token = useAuthToken();

  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [searchMode, setSearchMode] = useState<AiSearchMode>("hybrid");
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
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const me = useQuery({
    queryKey: ["auth", "me", token],
    queryFn: () => apiFetch<CurrentUser>("/auth/me"),
    enabled: token !== null,
  });
  const permissions = getBookPermissions(me.data);
  const branches = useActiveBranches();
  const { canManage } = permissions;
  const isStaff = (me.data?.roles ?? []).some((r) => r.role !== "customer");

  const isAiSearchActive = q.length > 0;

  const listParams = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (branchId) listParams.set("branchId", branchId);
  if (language) listParams.set("language", language);
  if (category) listParams.set("category", category);
  if (availableOnly) listParams.set("availableOnly", "true");

  const books = useQuery({
    queryKey: ["books", "list", { branchId, language, category, availableOnly, page }],
    queryFn: () => apiFetch<ListBooksResponse>(`/books?${listParams.toString()}`),
    enabled: token !== null && !isAiSearchActive,
  });

  const aiParams = new URLSearchParams({
    q,
    mode: searchMode,
    limit: String(AI_SEARCH_LIMIT),
  });
  if (branchId) aiParams.set("branchId", branchId);
  if (language) aiParams.set("language", language);

  const aiSearch = useQuery({
    queryKey: ["books", "ai-search", { q, branchId, language, mode: searchMode, limit: AI_SEARCH_LIMIT }],
    queryFn: () => apiFetch<AiSearchResponse>(`/books/ai-search?${aiParams.toString()}`),
    enabled: token !== null && isAiSearchActive,
    placeholderData: keepPreviousData,
  });

  const removeBook = useMutation({
    mutationFn: (id: string) => apiFetch<unknown>(`/books/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setDeleteError(null);
      await queryClient.invalidateQueries({ queryKey: ["books"] });
    },
    onError: (e: Error) => setDeleteError(e.message),
  });

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    setQ(searchInput.trim());
    setPage(1);
  }

  function applySuggestion(suggestion: string) {
    setSearchInput(suggestion);
    setQ(suggestion);
    setPage(1);
  }

  function clearSearch() {
    setSearchInput("");
    setQ("");
    setPage(1);
  }

  function resetFilters() {
    setSearchInput("");
    setQ("");
    setSearchMode("hybrid");
    setBranchId("");
    setLanguage("");
    setCategory("");
    setAvailableOnly(false);
    setPage(1);
  }

  function pickCategory(tag: string) {
    setSearchInput("");
    setQ("");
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

      {/* Thanh tìm kiếm AI ngữ nghĩa (Hybrid Search + RRF) */}
      <div className="flex flex-col gap-3 border border-hairline bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-signal" aria-hidden="true" />
            <span className="font-mono text-xs font-semibold uppercase tracking-wide text-ink">
              Tìm kiếm sách bằng AI
            </span>
            <span className="hidden text-xs text-neutral-500 sm:inline">
              · Hỗ trợ mô tả tự nhiên đa ngôn ngữ (Việt – Anh – Nhật)
            </span>
          </div>

          <div
            className="inline-flex border border-hairline bg-blueprint p-0.5"
            role="group"
            aria-label="Chế độ truy xuất AI"
          >
            {SEARCH_MODES.map((opt) => {
              const active = searchMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  title={opt.title}
                  aria-pressed={active}
                  onClick={() => setSearchMode(opt.value)}
                  className={`px-2.5 py-1 font-mono text-xs transition-colors ${
                    active ? "bg-ink font-semibold text-white" : "text-neutral-700 hover:bg-concrete"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <input
              className="h-11 w-full border border-hairline bg-blueprint/50 px-3.5 pr-9 text-sm text-ink placeholder:text-neutral-500 focus:bg-white focus-visible:outline-2 focus-visible:outline-signal"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Mô tả nội dung cần tìm bằng tiếng Việt, Anh hoặc Nhật (vd: sách thiết kế hệ thống phân tán)..."
              aria-label="Tìm kiếm sách bằng AI ngữ nghĩa"
            />
            {searchInput && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 px-1.5 py-0.5 font-mono text-xs text-neutral-500 hover:text-ink"
              >
                ✕
              </button>
            )}
          </div>
          <Button
            type="submit"
            className="h-11 shrink-0 px-5"
            disabled={aiSearch.isFetching && isAiSearchActive}
          >
            {aiSearch.isFetching && isAiSearchActive ? "Đang tìm..." : "Tìm bằng AI"}
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-mono text-neutral-500">Gợi ý nhanh:</span>
          {QUICK_SUGGESTIONS.map((suggestion) => {
            const active = q === suggestion;
            return (
              <button
                key={suggestion}
                type="button"
                onClick={() => applySuggestion(suggestion)}
                className={`rounded-full border px-2.5 py-1 transition-colors ${
                  active
                    ? "border-ink bg-ink text-white"
                    : "border-hairline bg-concrete text-ink hover:border-ink/40 hover:bg-blueprint"
                }`}
              >
                {suggestion}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bộ lọc đồng bộ (Chi nhánh, Ngôn ngữ áp dụng cho cả AI Search và danh mục thường) */}
      <div className="flex flex-wrap items-center gap-3 border border-hairline bg-concrete p-4">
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
          {(branches.data ?? []).map((b) => (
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
          <option value="">Tất cả ngôn ngữ</option>
          <option value="vi">Tiếng Việt</option>
          <option value="en">Tiếng Anh</option>
          <option value="ja">Tiếng Nhật</option>
        </select>

        {!isAiSearchActive && (
          <>
            <select
              className={FIELD}
              value={category}
              onChange={(e) => pickCategory(e.target.value)}
              aria-label="Thể loại"
            >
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
          </>
        )}

        <Button variant="outline" className="h-10 px-4" onClick={resetFilters}>
          Đặt lại bộ lọc
        </Button>

        {!isAiSearchActive && category && (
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

      {isAiSearchActive ? (
        <AiSearchResults
          query={q}
          mode={searchMode}
          selectedBranchId={branchId || undefined}
          items={aiSearch.data?.data ?? []}
          meta={aiSearch.data?.meta}
          isPending={aiSearch.isPending}
          isFetching={aiSearch.isFetching}
          isError={aiSearch.isError}
          errorMessage={aiSearch.error?.message}
          permissions={permissions}
          isStaff={isStaff}
          onOpenCopies={setDrawerBookId}
          onEditBook={(book) => setFormBook(book)}
          onPickCategory={pickCategory}
          onClearSearch={clearSearch}
        />
      ) : (
        <>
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
                      <button
                        type="button"
                        className="text-left font-semibold hover:underline"
                        onClick={() => setDrawerBookId(book.id)}
                      >
                        {book.title}
                      </button>
                      <p className="text-neutral-600">{book.authors}</p>
                      <p className="text-xs text-neutral-600">
                        {book.description.length > 100 ? `${book.description.slice(0, 100)}...` : book.description}
                      </p>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs">
                      <p>{formatBookLanguage(book.language)}</p>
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
                                category === tag
                                  ? "border-ink bg-ink text-white"
                                  : "border-hairline bg-concrete hover:bg-white"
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
                          <li
                            key={b.branchId}
                            className="border border-hairline bg-concrete px-1.5 py-0.5 font-mono text-xs"
                          >
                            {b.branchCode}: {b.available}/{b.total}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          className="h-8 px-3 text-xs"
                          onClick={() => setDrawerBookId(book.id)}
                        >
                          Bản sao
                        </Button>
                        {canModifyBook(permissions, book.branches.map((b) => b.branchId)) && (
                          <>
                            <Button
                              variant="outline"
                              className="h-8 px-3 text-xs"
                              onClick={() => setFormBook(book)}
                            >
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
                <Button
                  variant="outline"
                  className="h-9 px-4"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  ← Trước
                </Button>
                <Button
                  variant="outline"
                  className="h-9 px-4"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Sau →
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {drawerBookId && (
        <BookCopiesDrawer bookId={drawerBookId} permissions={permissions} onClose={() => setDrawerBookId(null)} />
      )}
      {formBook && (
        <BookFormModal book={formBook === "new" ? undefined : formBook} onClose={() => setFormBook(null)} />
      )}
    </section>
  );
}
