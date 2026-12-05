"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { apiFetch } from "@/lib/api-client";
import { readToken, useAuthToken } from "@/lib/auth-token";
import type { CurrentUser } from "@/types/auth";

/** Người đang đăng nhập (GET /auth/me), dùng chung bộ đệm với các trang khác. Không tự chuyển trang. */
export function useMe() {
  const token = useAuthToken();
  return useQuery({
    queryKey: ["auth", "me", token],
    queryFn: () => apiFetch<CurrentUser>("/auth/me"),
    enabled: token !== null,
  });
}

/** Như useMe(), nhưng chưa đăng nhập (hoặc token hết hạn) thì về trang đăng nhập. */
export function useRequiredUser() {
  const router = useRouter();
  const token = useAuthToken();
  // Đọc thẳng localStorage thay vì `token`: lần render đầu (hydrate) `token` luôn là null.
  useEffect(() => {
    if (!readToken()) router.replace("/login");
  }, [token, router]);
  return useMe();
}
