"use client";

import Link from "next/link";
import { useMe } from "@/components/features/auth/useCurrentUser";
import { useAuthToken } from "@/lib/auth-token";
import { hasAnyRole, MANAGER_ROLES, STAFF_ROLES } from "@/lib/roles";
import { cn } from "@/lib/utils";
import type { CurrentUser } from "@/types/auth";

interface NavItem {
  href: string;
  label: string;
  /**
   * Hiện khi nào (chỉ là giao diện; API vẫn kiểm tra quyền). Bỏ trống = luôn hiện, kể cả khi chưa đăng nhập.
   * `user` là undefined khi chưa đăng nhập hoặc đang tải.
   */
  show?: (ctx: { loggedIn: boolean; user: CurrentUser | undefined }) => boolean;
}

interface NavSection {
  /** Mã phân hệ trong đề cương (A–I). */
  code: string;
  title: string;
  items: NavItem[];
}

const loggedIn = ({ loggedIn }: { loggedIn: boolean }) => loggedIn;

/** Xếp theo thứ tự phân hệ A → I. Phân hệ chưa có trang thì chưa có mục. */
const SECTIONS: NavSection[] = [
  {
    code: "A",
    title: "Tài khoản & chi nhánh",
    items: [
      { href: "/branches", label: "Chi nhánh" },
      { href: "/accounts", label: "Tài khoản nhân viên", show: ({ user }) => hasAnyRole(user, MANAGER_ROLES) },
      { href: "/counter/customers", label: "Tạo tài khoản khách", show: ({ user }) => hasAnyRole(user, STAFF_ROLES) },
    ],
  },
  {
    code: "B",
    title: "Chỗ trống",
    items: [
      { href: "/occupancy", label: "Chỗ trống các chi nhánh" },
      { href: "/counter", label: "Quầy check-in", show: ({ user }) => hasAnyRole(user, STAFF_ROLES) },
    ],
  },
  {
    code: "C",
    title: "Giá & gói tháng",
    items: [
      { href: "/pricing", label: "Bảng giá", show: ({ user }) => hasAnyRole(user, STAFF_ROLES) },
      { href: "/counter/memberships", label: "Bán gói tháng", show: ({ user }) => hasAnyRole(user, STAFF_ROLES) },
    ],
  },
  {
    code: "D",
    title: "Bán hàng & thanh toán",
    items: [{ href: "/pos", label: "Quầy bán hàng", show: ({ user }) => hasAnyRole(user, STAFF_ROLES) }],
  },
  {
    code: "E",
    title: "Thư viện",
    items: [
      { href: "/books", label: "Thư viện sách", show: loggedIn },
      { href: "/loans", label: "Mượn / Trả sách", show: loggedIn },
    ],
  },
];

function matches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Mục khớp đường dẫn dài nhất (vd. /counter/customers thắng /counter), để chỉ một mục được đánh dấu. */
function activeHref(pathname: string, hrefs: string[]): string | undefined {
  return hrefs.filter((href) => matches(pathname, href)).sort((a, b) => b.length - a.length)[0];
}

/** Danh sách điều hướng trong sidebar trái (và ngăn kéo trên mobile). Mục hiện theo vai trò người đang đăng nhập. */
export function SidebarNav({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const token = useAuthToken();
  const me = useMe();
  const ctx = { loggedIn: token !== null, user: me.data };

  const sections = SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.show || item.show(ctx)),
  })).filter((section) => section.items.length > 0);
  const current = activeHref(
    pathname,
    sections.flatMap((section) => section.items.map((item) => item.href)),
  );

  return (
    <nav aria-label="Điều hướng chính" className="flex flex-col gap-5 p-4">
      {sections.map((section) => (
        <div key={section.code} className="flex flex-col gap-1">
          <p className="px-3 pb-1 font-mono text-[11px] text-neutral-600">
            / {section.code} · {section.title}
          </p>
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const active = item.href === current;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex rounded-[4px] border-l-2 px-3 py-2 text-sm transition-colors",
                      "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-signal",
                      active
                        ? "border-signal bg-concrete font-semibold text-ink"
                        : "border-transparent text-neutral-600 hover:bg-concrete hover:text-ink",
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
