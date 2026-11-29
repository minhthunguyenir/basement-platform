// Khớp với response của apps/api/src/books (books.service.ts, books.schemas.ts).

export type CopyStatus = "available" | "on_loan" | "damaged" | "lost";
export type BookLanguage = "vi" | "en";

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
  cover_url: string | null;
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
  cover_url: string | null;
  book_copies: BookCopyItem[];
}

export interface ListBooksResponse {
  data: BookListItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

/** Payload tạo/sửa đầu sách (khớp createBookSchema). */
export interface BookPayload {
  title: string;
  authors: string;
  isbn: string | null;
  language: BookLanguage;
  description: string;
  categories: string[];
  coverUrl: string | null;
}
