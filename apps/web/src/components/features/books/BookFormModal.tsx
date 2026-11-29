"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import type { BookDetail, BookListItem, BookPayload, BookLanguage } from "@/types/books";

const AI_HINT_MIN = 120;
const FIELD = "h-11 w-full border border-hairline bg-white px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-signal";

interface BookFormModalProps {
  /** Có `book` = sửa, không có = thêm mới. */
  book?: Pick<BookListItem | BookDetail, "id" | "title" | "authors" | "isbn" | "language" | "description" | "categories" | "cover_url">;
  onClose: () => void;
}

export function BookFormModal({ book, onClose }: BookFormModalProps) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(book?.title ?? "");
  const [authors, setAuthors] = useState(book?.authors ?? "");
  const [isbn, setIsbn] = useState(book?.isbn ?? "");
  const [language, setLanguage] = useState<BookLanguage>(book?.language ?? "vi");
  const [categories, setCategories] = useState(book?.categories.join(", ") ?? "");
  const [coverUrl, setCoverUrl] = useState(book?.cover_url ?? "");
  const [description, setDescription] = useState(book?.description ?? "");
  const [formError, setFormError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (payload: BookPayload) =>
      book
        ? apiFetch<unknown>(`/books/${book.id}`, { method: "PATCH", body: payload })
        : apiFetch<unknown>("/books", { method: "POST", body: payload }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["books"] });
      if (book) await queryClient.invalidateQueries({ queryKey: ["book-detail", book.id] });
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const tags = categories
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    if (!title.trim()) return setFormError("Tên sách không được để trống.");
    if (!authors.trim()) return setFormError("Tác giả không được để trống.");
    if (!description.trim()) return setFormError("Mô tả không được để trống.");
    if (tags.length === 0) return setFormError("Nhập ít nhất 1 thể loại (cách nhau bằng dấu phẩy).");
    setFormError(null);
    mutation.mutate({
      title: title.trim(),
      authors: authors.trim(),
      isbn: isbn.trim() || null,
      language,
      description: description.trim(),
      categories: tags,
      coverUrl: coverUrl.trim() || null,
    });
  }

  const length = description.trim().length;
  const error = formError ?? (mutation.isError ? mutation.error.message : null);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="flex max-h-full w-full max-w-xl flex-col gap-4 overflow-y-auto border border-hairline bg-blueprint p-6">
        <div className="flex items-baseline justify-between border-b border-hairline pb-3">
          <h2 className="text-lg font-bold">{book ? "Sửa đầu sách" : "Thêm đầu sách"}</h2>
          <span className="font-mono text-xs text-neutral-600">/ {book ? "PATCH" : "POST"} books</span>
        </div>

        <label className="flex flex-col gap-1 text-sm font-semibold">
          Tên sách *
          <input className={FIELD} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={500} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Tác giả *
          <input className={FIELD} value={authors} onChange={(e) => setAuthors(e.target.value)} maxLength={500} />
        </label>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            ISBN
            <input className={`${FIELD} font-mono`} value={isbn} onChange={(e) => setIsbn(e.target.value)} maxLength={20} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Ngôn ngữ
            <select className={FIELD} value={language} onChange={(e) => setLanguage(e.target.value as BookLanguage)}>
              <option value="vi">Tiếng Việt</option>
              <option value="en">Tiếng Anh</option>
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Thể loại * <span className="text-xs font-normal text-neutral-600">(cách nhau bằng dấu phẩy)</span>
          <input className={FIELD} value={categories} onChange={(e) => setCategories(e.target.value)} placeholder="Tiểu thuyết, Kinh tế" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          URL ảnh bìa
          <input className={FIELD} type="url" value={coverUrl} onChange={(e) => setCoverUrl(e.target.value)} placeholder="https://..." />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Mô tả *
          <textarea
            className="min-h-32 w-full border border-hairline bg-white p-3 text-sm font-normal text-ink focus-visible:outline-2 focus-visible:outline-signal"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={5000}
          />
          <span className={`font-mono text-xs font-normal ${length >= AI_HINT_MIN ? "text-ink" : "text-signal"}`}>
            {length} ký tự ·{" "}
            {length >= AI_HINT_MIN
              ? "Đủ dài để Tìm kiếm AI hiểu nội dung sách."
              : `Nên viết từ ${AI_HINT_MIN} ký tự trở lên để Tìm kiếm AI hoạt động tốt (còn thiếu ${AI_HINT_MIN - length}).`}
          </span>
        </label>

        {error && (
          <p role="alert" className="text-sm text-signal">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? "Đang lưu..." : "Lưu"}
          </Button>
        </div>
      </form>
    </div>
  );
}
