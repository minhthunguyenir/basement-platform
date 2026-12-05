"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { describeRoles, hasAnyRole } from "@/lib/roles";
import type { CurrentUser, UserRoleName } from "@/types/auth";
import { useRequiredUser } from "./useCurrentUser";

/**
 * Khung trang cần đăng nhập và một trong các vai trò `roles`: hiện Skeleton khi đang tải (cold start Render),
 * lỗi kèm nút thử lại, hoặc thông báo thiếu quyền. Chỉ là lớp giao diện; API vẫn kiểm tra quyền.
 */
export function RoleGate({
  roles,
  children,
}: {
  roles: readonly UserRoleName[];
  children: (user: CurrentUser) => ReactNode;
}) {
  const me = useRequiredUser();

  if (!me.data) {
    return (
      <section className="flex flex-col gap-4 border border-hairline bg-white p-6">
        {me.isError ? (
          <>
            <p role="alert" className="text-sm text-signal">
              {me.error.message}
            </p>
            <Button className="self-start" onClick={() => void me.refetch()}>
              Thử lại
            </Button>
          </>
        ) : (
          <>
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-5 w-80 max-w-full" />
            <Skeleton className="h-40 w-full" />
            <p role="status" className="text-sm text-neutral-600">
              Đang kết nối máy chủ Basement...
            </p>
          </>
        )}
      </section>
    );
  }

  if (!hasAnyRole(me.data, roles)) {
    return (
      <section className="border border-hairline bg-white p-6">
        <p role="alert" className="text-sm text-signal">
          Trang này dành cho {describeRoles(roles)}. Tài khoản của bạn không có vai trò này.
        </p>
      </section>
    );
  }

  return <>{children(me.data)}</>;
}
