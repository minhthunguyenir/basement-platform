"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { useAuthToken } from "@/lib/auth-token";
import type { AnnouncementFeed } from "@/types/announcements";

/** Gọi lại định kỳ để bài mới (kể cả bài lên lịch vừa tới giờ đăng) tự hiện, không cần realtime. */
const REFRESH_MS = 60_000;

export const announcementKeys = {
  all: ["announcements"] as const,
  feed: (params: { branchId: string | null; page: number; pageSize: number }) =>
    ["announcements", "feed", params] as const,
  manage: (params: { status: string; page: number }) => ["announcements", "manage", params] as const,
  readers: (id: string) => ["announcements", "readers", id] as const,
};

/**
 * Bảng tin của người đang đăng nhập (GET /announcements). Gọi lại mỗi 60 giây và khi quay lại tab.
 * Chưa đăng nhập thì không gọi (API trả 401: thông báo chỉ dành cho người đã đăng nhập).
 */
export function useAnnouncementFeed(params: { branchId: string | null; page: number; pageSize: number }) {
  const token = useAuthToken();
  const query = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
  if (params.branchId) query.set("branchId", params.branchId);
  return useQuery({
    queryKey: [...announcementKeys.feed(params), token],
    queryFn: () => apiFetch<AnnouncementFeed>(`/announcements?${query.toString()}`),
    enabled: token !== null,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  });
}

/** Đánh dấu đã đọc một bài (gọi lại không lỗi), rồi làm mới chuông và bảng tin. */
export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/announcements/${id}/read`, { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: announcementKeys.all }),
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<{ marked: number }>("/announcements/read-all", { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: announcementKeys.all }),
  });
}
