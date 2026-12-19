"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { NotificationBell } from "@/components/features/announcements/NotificationBell";
import { cn } from "@/lib/utils";
import { SidebarNav } from "./SidebarNav";
import { UserMenu } from "./UserMenu";
import { useSidebarCollapsed } from "./useSidebarCollapsed";

/**
 * Khung chung của các trang (trừ /login): thanh trên (logo; chuông thông báo và người dùng ở góc phải) và sidebar trái.
 * Từ lg (≥ 1024px) sidebar nằm cố định bên trái, đóng/mở được bằng nút ở thanh trên (ghi nhớ trong trình duyệt);
 * nhỏ hơn thì mở bằng nút menu, hiện dạng ngăn kéo. Cả hai trượt nhẹ khi đóng/mở (tắt nếu máy bật giảm chuyển động).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-hairline bg-white px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Mở menu điều hướng"
            aria-expanded={menuOpen}
            aria-controls="sidebar-drawer"
            className="-ml-2 inline-flex size-10 items-center justify-center rounded-full hover:bg-concrete focus-visible:outline-2 focus-visible:outline-signal lg:hidden"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path d="M3 5h14M3 10h14M3 15h14" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Mở sidebar" : "Đóng sidebar"}
            title={collapsed ? "Mở sidebar" : "Đóng sidebar"}
            aria-expanded={!collapsed}
            aria-controls="sidebar"
            className="-ml-2 hidden size-10 items-center justify-center rounded-full hover:bg-concrete focus-visible:outline-2 focus-visible:outline-signal lg:inline-flex"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="1.5" />
              <path d="M7.75 3.75v12.5" />
              {!collapsed && <path d="M4.5 7h1.5M4.5 9.5h1.5M4.5 12h1.5" strokeLinecap="round" />}
            </svg>
          </button>
          <Link href="/" className="text-lg font-bold">
            Basement
          </Link>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <NotificationBell />
          <UserMenu />
        </div>
      </header>

      <div className="flex flex-1">
        {/*
          Thu gọn: CSS theo thuộc tính data-sidebar-collapsed trên <html> (globals.css) co chiều rộng về 0. Thuộc tính
          có ngay từ lần vẽ đầu (script trong app/layout.tsx), nên tải lại trang không nháy và không tự trượt.
          Phần bên trong giữ nguyên w-64 để chữ không xuống dòng khi đang trượt.
        */}
        <aside
          id="sidebar"
          inert={collapsed}
          className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-64 shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out motion-reduce:transition-none lg:block"
        >
          <div className="h-full w-64 overflow-y-auto border-r border-hairline bg-white transition-opacity duration-300 motion-reduce:transition-none">
            <SidebarNav pathname={pathname} />
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-8 sm:px-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">{children}</div>
        </main>
      </div>

      {/* Ngăn kéo luôn nằm trong DOM để trượt vào/ra; khi đóng thì invisible + inert (không nhận focus, không đọc). */}
      <div
        inert={!menuOpen}
        className={cn(
          "fixed inset-0 z-40 transition-[visibility] duration-300 motion-reduce:transition-none lg:hidden",
          menuOpen ? "visible" : "invisible",
        )}
      >
        <div
          className={cn(
            "absolute inset-0 bg-ink/40 transition-opacity duration-300 motion-reduce:transition-none",
            menuOpen ? "opacity-100" : "opacity-0",
          )}
          onClick={() => setMenuOpen(false)}
          aria-hidden
        />
        <div
          id="sidebar-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Điều hướng"
          className={cn(
            "absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-hairline bg-white",
            "transition-transform duration-300 ease-in-out motion-reduce:transition-none",
            menuOpen ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-hairline px-4">
            <Link href="/" onClick={() => setMenuOpen(false)} className="text-lg font-bold">
              Basement
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Đóng menu"
              className="inline-flex size-10 items-center justify-center rounded-full text-xl hover:bg-concrete focus-visible:outline-2 focus-visible:outline-signal"
            >
              ×
            </button>
          </div>
          <SidebarNav pathname={pathname} onNavigate={() => setMenuOpen(false)} />
        </div>
      </div>
    </div>
  );
}
