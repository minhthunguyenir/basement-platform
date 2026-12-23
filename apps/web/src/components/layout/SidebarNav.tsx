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
  title: string;
  items: NavItem[];
}

const loggedIn = ({ loggedIn }: { loggedIn: boolean }) => loggedIn;
const staff = ({ user }: { user: CurrentUser | undefined }) => hasAnyRole(user, STAFF_ROLES);
const manager = ({ user }: { user: CurrentUser | undefined }) => hasAnyRole(user, MANAGER_ROLES);

/**
 * Nhóm theo công việc, không theo phân hệ trong đề cương. Trang con (vd. /counter/customers) nằm cùng nhóm
 * với trang cha, để sidebar khớp với breadcrumbs.
 */
const SECTIONS: NavSection[] = [
  {
    title: "Chỗ trống",
    items: [
      { href: "/occupancy", label: "Chỗ trống các chi nhánh" },
      { href: "/branches", label: "Chi nhánh" },
    ],
  },
  {
    title: "Quầy",
    items: [
      { href: "/counter", label: "Check-in / Check-out", show: staff },
      { href: "/counter/customers", label: "Tạo tài khoản khách", show: staff },
      { href: "/counter/memberships", label: "Bán gói tháng", show: staff },
      { href: "/pos", label: "Quầy bán hàng", show: staff },
    ],
  },
  {
    title: "Thư viện",
    items: [
      { href: "/books", label: "Thư viện sách", show: loggedIn },
      { href: "/loans", label: "Mượn / Trả sách", show: loggedIn },
    ],
  },
  {
    title: "Thông báo",
    items: [
      { href: "/notifications", label: "Bảng tin", show: loggedIn },
      { href: "/notifications/manage", label: "Soạn thông báo", show: manager },
    ],
  },
  {
    title: "Quản lý",
    items: [
      { href: "/customers", label: "Khách hàng", show: staff },
      { href: "/accounts", label: "Tài khoản nhân viên", show: manager },
      { href: "/pricing", label: "Bảng giá", show: staff },
      { href: "/ideas", label: "Bảng ý tưởng", show: staff },
      { href: "/reports", label: "Báo cáo", show: manager },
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
        <div key={section.title} className="flex flex-col gap-1">
          <p className="mx-3 mb-1 border-b border-hairline pb-1.5 font-mono text-[11px] font-semibold tracking-wider text-ink uppercase">
            {section.title}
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
