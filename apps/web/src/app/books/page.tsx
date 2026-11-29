import Link from "next/link";
import { BooksCatalogView } from "@/components/features/books/BooksCatalogView";

export default function BooksPage() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <header className="flex items-baseline justify-between border-b border-hairline pb-4">
        <Link href="/" className="text-lg font-bold">
          Basement
        </Link>
        <span className="font-mono text-xs text-neutral-600">/ Thư viện sách</span>
      </header>
      <BooksCatalogView />
    </main>
  );
}
