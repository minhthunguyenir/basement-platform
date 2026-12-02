"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatBookLanguage,
  type AiSearchBookItem,
  type AiSearchMatchedBy,
  type AiSearchMeta,
  type AiSearchMode,
} from "@/types/books";
import { canModifyBook, type BookPermissions } from "./permissions";

const MATCH_BADGE: Record<AiSearchMatchedBy, { label: string; className: string }> = {
  both: {
    label: "Khớp từ khóa & ngữ nghĩa",
    className: "border-ink bg-ink text-white",
  },
  vector: {
    label: "Khớp ngữ nghĩa AI",
    className: "border-signal bg-signal/10 text-signal",
  },
  lexical: {
    label: "Khớp từ khóa",
    className: "border-hairline bg-concrete text-ink",
  },
};

const MODE_LABEL: Record<AiSearchMode, string> = {
  hybrid: "Hybrid AI (RRF)",
  lexical: "Từ khóa (Lexical)",
  vector: "Ngữ nghĩa (Vector)",
};

interface AiSearchResultsProps {
  query: string;
  mode: AiSearchMode;
  selectedBranchId?: string;
  items: AiSearchBookItem[];
  meta?: AiSearchMeta;
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
  errorMessage?: string;
  permissions: BookPermissions;
  isStaff: boolean;
  onOpenCopies: (bookId: string) => void;
  onEditBook: (book: AiSearchBookItem) => void;
  onPickCategory: (tag: string) => void;
  onClearSearch: () => void;
}

export function AiSearchResults({
  query,
  mode,
  selectedBranchId,
  items,
  meta,
  isPending,
  isFetching,
  isError,
  errorMessage,
  permissions,
  isStaff,
  onOpenCopies,
  onEditBook,
  onPickCategory,
  onClearSearch,
}: AiSearchResultsProps) {
  const [showRrfStats, setShowRrfStats] = useState(false);
  const effectiveMode = meta?.effectiveMode ?? mode;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-hairline bg-concrete px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2 font-mono text-neutral-700">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
            <span className="inline-block h-2 w-2 rounded-full bg-signal" aria-hidden="true" />
            AI Search
          </span>
          <span>·</span>
          <span>Chế độ: {MODE_LABEL[effectiveMode]}</span>
          {meta && !isPending && (
            <>
              <span>·</span>
              <span>
                {meta.total} kết quả cho &ldquo;{meta.q || query}&rdquo;
              </span>
            </>
          )}
          {isFetching && !isPending && <span className="text-signal">Đang cập nhật...</span>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-xs text-neutral-700 select-none">
            <input
              type="checkbox"
              checked={showRrfStats}
              onChange={(e) => setShowRrfStats(e.target.checked)}
              className="accent-ink"
            />
            Hiện thông số RRF
          </label>
          <button
            type="button"
            onClick={onClearSearch}
            className="font-mono text-xs text-signal underline hover:opacity-80"
          >
            Quay lại danh mục thường
          </button>
        </div>
      </div>

      {meta?.fallback && (
        <p className="border border-hairline bg-white px-4 py-2.5 text-xs text-neutral-700">
          Dịch vụ embedding tạm thời không khả dụng — hệ thống đã tự động chuyển sang tìm kiếm theo từ khóa (Lexical).
        </p>
      )}

      {isError && (
        <p role="alert" className="border border-signal bg-white p-4 text-sm text-signal">
          {errorMessage ?? "Không thể thực hiện tìm kiếm AI. Vui lòng thử lại."}
        </p>
      )}

      {isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Đang tìm kiếm sách bằng AI">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      )}

      {!isPending && !isError && items.length === 0 && (
        <div className="border border-hairline bg-white px-6 py-10 text-center">
          <p className="text-sm font-semibold text-ink">
            Không tìm thấy đầu sách phù hợp với &ldquo;{query}&rdquo;.
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            Thử diễn đạt ngắn gọn hơn, chọn ngôn ngữ &ldquo;Tất cả&rdquo; để tìm xuyên ngôn ngữ, hoặc chuyển sang chế độ Hybrid AI.
          </p>
        </div>
      )}

      {!isPending && !isError && items.length > 0 && (
        <ol className="flex flex-col gap-3">
          {items.map((book, index) => {
            const badge = MATCH_BADGE[book.matchedBy];
            const description = book.description ?? "";
            const availableBranches = book.branches.filter((b) => b.available > 0);
            const hasAvailable = book.availableCopies > 0;

            return (
              <li
                key={book.id}
                className="flex flex-col gap-3 border border-hairline bg-white p-4 transition-colors hover:border-ink/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-neutral-500">
                      #{index + 1}
                    </span>
                    <span className={`border px-2 py-0.5 text-xs font-semibold ${badge.className}`}>
                      {badge.label}
                    </span>
                    <span className="border border-hairline bg-blueprint px-2 py-0.5 font-mono text-xs text-neutral-700">
                      {formatBookLanguage(book.language)}
                    </span>
                  </div>

                  {showRrfStats && (
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-neutral-600">
                      <span title="Điểm hợp nhất Weighted RRF (k = 60)">
                        Score: <strong className="text-ink">{book.score.toFixed(4)}</strong>
                      </span>
                      <span className="text-neutral-500">
                        · Vector {book.rankVector !== null ? `#${book.rankVector}` : "—"} · Lexical{" "}
                        {book.rankLexical !== null ? `#${book.rankLexical}` : "—"}
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_auto]">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenCopies(book.id)}
                        className="text-left text-base font-bold text-ink hover:underline"
                      >
                        {book.title}
                      </button>
                      {book.isbn && (
                        <span className="font-mono text-xs text-neutral-500">ISBN {book.isbn}</span>
                      )}
                    </div>

                    {book.authors && <p className="text-sm font-medium text-neutral-700">{book.authors}</p>}

                    {description && (
                      <p className="line-clamp-2 text-sm leading-relaxed text-neutral-600">{description}</p>
                    )}

                    {book.categories.length > 0 && (
                      <ul className="mt-1 flex flex-wrap gap-1.5">
                        {book.categories.map((tag) => (
                          <li key={tag}>
                            <button
                              type="button"
                              onClick={() => onPickCategory(tag)}
                              className="rounded-full border border-hairline bg-concrete px-2.5 py-0.5 text-xs text-ink hover:bg-blueprint"
                            >
                              {tag}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="flex flex-col justify-between gap-3 border-t border-hairline pt-3 lg:min-w-64 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-full ${
                            hasAvailable ? "bg-available" : "bg-occupied"
                          }`}
                          aria-hidden="true"
                        />
                        <span className={hasAvailable ? "text-available" : "text-occupied"}>
                          Còn {book.availableCopies} / {book.totalCopies} cuốn khả dụng
                        </span>
                      </div>

                      {book.branches.length > 0 ? (
                        <div className="flex flex-col gap-1">
                          <span className="font-mono text-[11px] text-neutral-500">
                            {availableBranches.length > 0 ? "Chi nhánh có sẵn:" : "Phân bổ chi nhánh:"}
                          </span>
                          <ul className="flex flex-wrap gap-1.5">
                            {book.branches.map((b) => {
                              const isSelected = Boolean(selectedBranchId && b.branchId === selectedBranchId);
                              const colorClass =
                                b.available > 0
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                  : "border-rose-200 bg-rose-50/70 text-neutral-500";
                              return (
                                <li
                                  key={b.branchId}
                                  className={`border px-2 py-0.5 font-mono text-xs ${colorClass} ${
                                    isSelected ? "font-semibold ring-2 ring-ink/60" : ""
                                  }`}
                                  title={b.branchName}
                                >
                                  {b.branchCode}: {b.available}/{b.total}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ) : (
                        <p className="font-mono text-xs text-neutral-500">Chưa có bản sao tại chi nhánh đã chọn.</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" className="h-8 px-3 text-xs" onClick={() => onOpenCopies(book.id)}>
                        Xem bản sao
                      </Button>
                      {isStaff && hasAvailable && (
                        <Link
                          href={`/loans?bookId=${encodeURIComponent(book.id)}`}
                          className="inline-flex h-8 items-center justify-center rounded-full bg-ink px-3 text-xs font-semibold text-white transition-colors hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
                        >
                          Cho mượn
                        </Link>
                      )}
                      {canModifyBook(permissions, book.branches.map((b) => b.branchId)) && (
                        <Button variant="outline" className="h-8 px-3 text-xs" onClick={() => onEditBook(book)}>
                          Sửa
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
