"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { compareBranchCodes } from "@/lib/constants";
import type { Branch } from "@/types/branches";

function sortBranches(branches: Branch[]): Branch[] {
  return [...branches].sort((a, b) => compareBranchCodes(a.code, b.code));
}

/**
 * Chi nhánh đang hoạt động (GET /branches, công khai), xếp theo quy ước hiển thị (lib/constants.ts).
 * Dùng chung một bộ đệm cho mọi màn hình; thêm/sửa/khóa chi nhánh thì invalidate ["branches"].
 */
export function useActiveBranches() {
  return useQuery({
    queryKey: ["branches", "active"],
    queryFn: () => apiFetch<Branch[]>("/branches"),
    select: sortBranches,
  });
}
