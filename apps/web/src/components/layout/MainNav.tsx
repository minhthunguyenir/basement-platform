import Link from "next/link";

const LINKS = [
  { href: "/books", label: "Thư viện sách" },
  { href: "/loans", label: "Mượn / Trả sách" },
] as const;

/** Thanh điều hướng chính; `current` là đường dẫn đang mở. */
export function MainNav({ current }: { current: string }) {
  return (
    <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-hairline pb-4">
      <Link href="/" className="text-lg font-bold">
        Basement
      </Link>
      <nav className="flex gap-4 font-mono text-xs" aria-label="Điều hướng chính">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={current === l.href ? "font-bold text-ink underline" : "text-neutral-600 hover:text-ink"}
          >
            / {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
