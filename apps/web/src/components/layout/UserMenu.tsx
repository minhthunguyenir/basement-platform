"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { useMe } from "@/components/features/auth/useCurrentUser";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthToken } from "@/lib/auth-token";
import { primaryRoleLabel } from "@/lib/roles";
import type { CurrentUser } from "@/types/auth";

const subscribeNothing = () => () => {};

/** Chữ cái đầu của tên gọi (từ cuối trong họ tên tiếng Việt), vd. "Nguyễn Đại Bình" → "B". */
function initial(user: CurrentUser): string {
  const name = user.fullName?.trim().split(/\s+/).at(-1) ?? user.email ?? user.phone ?? "?";
  return name.charAt(0).toUpperCase();
}

/**
 * Góc phải thanh trên: chưa đăng nhập thì nút "Đăng nhập"; đã đăng nhập thì tên và vai trò, bấm vào để xem
 * thông tin tài khoản (/account).
 */
export function UserMenu() {
  // Lúc render ở server và lần hydrate đầu chưa đọc được localStorage: hiện khung giữ chỗ để không nháy nút "Đăng nhập".
  const hydrated = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  const token = useAuthToken();
  const me = useMe();

  if (!hydrated) return <Skeleton className="h-10 w-36 rounded-full" />;

  if (!token) {
    return (
      <Link
        href="/login"
        className="inline-flex h-10 items-center justify-center rounded-full bg-ink px-5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      >
        Đăng nhập
      </Link>
    );
  }

  if (!me.data) {
    if (!me.isError) return <Skeleton className="h-10 w-36 rounded-full" />;
    // Lỗi mạng / máy chủ: trang /account có thông báo lỗi và nút thử lại.
    return (
      <Link
        href="/account"
        className="inline-flex h-10 items-center rounded-full border border-hairline bg-white px-4 text-sm font-semibold hover:bg-concrete"
      >
        Tài khoản
      </Link>
    );
  }

  const user = me.data;
  const name = user.fullName ?? user.email ?? user.phone ?? user.memberCode;
  const role = primaryRoleLabel(user);
  return (
    <Link
      href="/account"
      title="Thông tin tài khoản"
      aria-label={`${name}, ${role}. Xem thông tin tài khoản`}
      className="flex min-w-0 items-center gap-2 rounded-full border border-hairline bg-white py-1 pr-4 pl-1 transition-colors hover:bg-concrete focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
    >
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-white"
      >
        {initial(user)}
      </span>
      <span className="flex min-w-0 flex-col text-left leading-tight">
        <span className="max-w-[9rem] truncate text-sm font-semibold sm:max-w-[14rem]">{name}</span>
        <span className="max-w-[9rem] truncate font-mono text-[11px] text-neutral-600 sm:max-w-[14rem]">{role}</span>
      </span>
    </Link>
  );
}
