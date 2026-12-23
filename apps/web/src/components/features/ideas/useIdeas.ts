"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createIdea, deleteIdea, getIdea, listIdeas, updateIdea, updateIdeaStatus } from "@/lib/ideas-api";
import { useAuthToken } from "@/lib/auth-token";
import {
  IDEA_MAX_PAGE_SIZE,
  type CreateIdeaPayload,
  type IdeaView,
  type UpdateIdeaPayload,
  type UpdateIdeaStatusPayload,
} from "@/types/ideas";

export const ideaKeys = {
  all: ["ideas"] as const,
  board: (params: { branchId?: string; includeDeleted: boolean }) => ["ideas", "board", params] as const,
  detail: (id: string) => ["ideas", "detail", id] as const,
};

/**
 * Danh sách ý tưởng cho bảng 4 cột (GET /ideas), tải tối đa 50 bài mỗi trang và hỗ trợ "Tải thêm"
 * khi tổng số bài vượt quá 1 trang.
 */
export function useIdeasBoard(params: { branchId?: string; includeDeleted: boolean }) {
  const token = useAuthToken();
  return useInfiniteQuery({
    queryKey: [...ideaKeys.board(params), token],
    queryFn: ({ pageParam }) =>
      listIdeas({
        branchId: params.branchId,
        includeDeleted: params.includeDeleted,
        page: pageParam,
        pageSize: IDEA_MAX_PAGE_SIZE,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page * lastPage.pageSize < lastPage.total ? lastPage.page + 1 : undefined,
    enabled: token !== null,
  });
}

export function useIdeaDetail(id: string | null, initialData?: IdeaView) {
  const token = useAuthToken();
  return useQuery({
    queryKey: [...ideaKeys.detail(id ?? ""), token],
    queryFn: () => getIdea(id!),
    enabled: token !== null && id !== null,
    initialData,
  });
}

export function useCreateIdea() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateIdeaPayload) => createIdea(payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ideaKeys.all }),
  });
}

export function useUpdateIdea(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateIdeaPayload) => updateIdea(id, payload),
    onSuccess: (updated) => {
      queryClient.setQueriesData({ queryKey: ideaKeys.detail(id) }, updated);
      return queryClient.invalidateQueries({ queryKey: ideaKeys.all });
    },
  });
}

export function useUpdateIdeaStatus(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateIdeaStatusPayload) => updateIdeaStatus(id, payload),
    onSuccess: (updated) => {
      queryClient.setQueriesData({ queryKey: ideaKeys.detail(id) }, updated);
      return queryClient.invalidateQueries({ queryKey: ideaKeys.all });
    },
  });
}

export function useDeleteIdea(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deleteIdea(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ideaKeys.all }),
  });
}
