"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { clearToken } from "@/lib/auth-token";
import { hasAnyRole, isOwner, ROLE_LABELS } from "@/lib/roles";
import { MyMemberships } from "../memberships/MyMemberships";
import { MemberQrCode } from "./MemberQrCode";
import { useRequiredUser } from "./useCurrentUser";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-t border-hairline py-3 sm:flex-row sm:gap-6">
      <dt className="text-sm text-neutral-600 sm:w-40 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 text-sm wrap-break-word">{children}</dd>
    </div>
  );
}

function Empty() {
  return <span className="text-neutral-600">(chưa có)</span>;
}

/** Thông tin người đang đăng nhập (GET /auth/me). Chưa đăng nhập thì về trang đăng nhập. */
export function AccountProfile() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useRequiredUser();

  function logout() {
    clearToken();
    queryClient.clear();
    router.replace("/");
  }

  if (!me.data) {
    return (
      <section className="flex flex-col gap-4 border border-hairline bg-white p-6">
        {me.isError ? (
          <>
            <p role="alert" className="text-sm text-signal">
              {me.error.message}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => void me.refetch()}>Thử lại</Button>
              <Button variant="outline" onClick={logout}>
                Đăng xuất
              </Button>
            </div>
          </>
        ) : (
          <>
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-5 w-72 max-w-full" />
            <Skeleton className="h-40 w-full" />
            <p role="status" className="text-sm text-neutral-600">
              Đang kết nối máy chủ Basement...
            </p>
          </>
        )}
      </section>
    );
  }

  const user = me.data;
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <p className="font-mono text-xs text-neutral-600">/ Tài khoản của tôi</p>
        <h1 className="text-2xl font-bold">{user.fullName ?? user.email ?? user.phone ?? user.memberCode}</h1>
      </div>

      <div className="flex max-w-3xl flex-col gap-6 border border-hairline bg-white p-5 sm:p-6">
        <div className="flex flex-col">
          <p className="pb-2 font-mono text-xs text-neutral-600">/ 01 Thông tin</p>
          <dl className="flex flex-col">
            <Row label="Họ tên">{user.fullName ?? <Empty />}</Row>
            <Row label="Email">{user.email ?? <Empty />}</Row>
            <Row label="Số điện thoại">{user.phone ? <span className="font-mono">{user.phone}</span> : <Empty />}</Row>
            <Row label="Mã thành viên">
              <div className="flex flex-col gap-2">
                <MemberQrCode memberCode={user.memberCode} />
                <span className="text-xs text-neutral-600">Đưa mã này cho quầy quét khi vào và khi về.</span>
              </div>
            </Row>
          </dl>
          {!isOwner(user) && (
            <p className="border-t border-hairline pt-3 text-xs text-neutral-600">
              Cần sửa họ tên, số điện thoại hoặc email? Liên hệ chủ chuỗi.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <p className="font-mono text-xs text-neutral-600">/ 02 Vai trò</p>
          {user.roles.length === 0 ? (
            <p className="text-sm text-neutral-600">Tài khoản chưa được gán vai trò nào.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {user.roles.map((role) => (
                <li
                  key={`${role.role}-${role.branch?.id ?? "all"}`}
                  className="inline-flex items-center gap-2 rounded-full border border-hairline bg-concrete px-3 py-1 text-sm"
                >
                  <span className="font-semibold">{ROLE_LABELS[role.role]}</span>
                  <span className="font-mono text-xs text-neutral-600">
                    {role.branch ? `[${role.branch.code}] ${role.branch.name}` : "[Toàn chuỗi]"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {hasAnyRole(user, ["customer"]) && (
          <div className="flex flex-col gap-2">
            <p className="font-mono text-xs text-neutral-600">/ 03 Gói tháng</p>
            <MyMemberships />
          </div>
        )}

        <div className="flex flex-wrap gap-3 border-t border-hairline pt-5">
          <Link
            href="/account/password"
            className="inline-flex h-11 items-center justify-center rounded-full bg-ink px-6 text-sm font-semibold text-white transition-colors hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
          >
            Đổi mật khẩu
          </Link>
          <Button variant="outline" onClick={logout}>
            Đăng xuất
          </Button>
        </div>
      </div>
    </section>
  );
}
