// Khớp với response của apps/api/src/books (books.service.ts, books.schemas.ts).

export type CopyStatus = "available" | "on_loan" | "damaged" | "lost";
export type BookLanguage = "vi" | "en" | "ja";
export type AiSearchMode = "hybrid" | "lexical" | "vector";
export type AiSearchMatchedBy = "both" | "lexical" | "vector";

export const BOOK_LANGUAGE_LABELS: Record<BookLanguage, string> = {
  vi: "Tiếng Việt",
  en: "Tiếng Anh",
  ja: "Tiếng Nhật",
};

export function formatBookLanguage(language: string): string {
  return BOOK_LANGUAGE_LABELS[language as BookLanguage] ?? language.toUpperCase();
}

export interface BranchStock {
  branchId: string;
  branchCode: string;
  branchName: string;
  total: number;
  available: number;
}

export interface BookListItem {
  id: string;
  title: string;
  authors: string;
  isbn: string | null;
  language: BookLanguage;
  description: string;
  categories: string[];
  totalCopies: number;
  availableCopies: number;
  branches: BranchStock[];
}

export interface BookCopyItem {
  id: string;
  branch_id: string;
  book_id: string;
  barcode: string;
  status: CopyStatus;
  branches: { id: string; code: string; name: string };
}

export interface BookDetail {
  id: string;
  title: string;
  authors: string;
  isbn: string | null;
  language: BookLanguage;
  description: string;
  categories: string[];
  book_copies: BookCopyItem[];
}

export interface ListBooksResponse {
  data: BookListItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface AiSearchBookItem extends BookListItem {
  score: number;
  matchedBy: AiSearchMatchedBy;
  rankLexical: number | null;
  rankVector: number | null;
  shelfLocations: string[];
}

export interface AiSearchMeta {
  q: string;
  mode: AiSearchMode;
  effectiveMode: AiSearchMode;
  fallback?: boolean;
  total: number;
  limit: number;
}

export interface AiSearchResponse {
  data: AiSearchBookItem[];
  meta: AiSearchMeta;
}

/** Payload tạo/sửa đầu sách (khớp createBookSchema). */
export interface BookPayload {
  title: string;
  authors: string;
  isbn: string | null;
  language: BookLanguage;
  description: string;
  categories: string[];
}
