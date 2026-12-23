import { hasAnyRole, hasRoleAt, MANAGER_ROLES, STAFF_ROLES } from "@/lib/roles";
import type { CurrentUser } from "@/types/auth";
import type { Branch } from "@/types/branches";
import type { IdeaBranchRef, IdeaStatus, IdeaUserRef, IdeaView } from "@/types/ideas";

export const IDEA_STATUSES: readonly IdeaStatus[] = ["pending", "reviewing", "resolved", "rejected"];

export const IDEA_STATUS_LABELS: Record<IdeaStatus, string> = {
  pending: "Chờ duyệt",
  reviewing: "Đang xem xét",
  resolved: "Đã xử lý",
  rejected: "Từ chối",
};

export const IDEA_STATUS_BADGE: Record<IdeaStatus, "neutral" | "ink" | "available" | "signal"> = {
  pending: "neutral",
  reviewing: "ink",
  resolved: "available",
  rejected: "signal",
};

export const IDEA_STATUS_COLUMN_ACCENT: Record<IdeaStatus, string> = {
  pending: "border-t-neutral-400",
  reviewing: "border-t-ink",
  resolved: "border-t-available",
  rejected: "border-t-signal",
};

/** Chủ chuỗi hoặc quản lý toàn chuỗi (branch = null): duyệt được cả bài toàn chuỗi. */
export function isChainManager(user: CurrentUser): boolean {
  return user.roles.some((r) => MANAGER_ROLES.includes(r.role) && r.branch === null);
}

/** Có quyền bật công tắc "Hiện bài đã ẩn" (tương ứng MANAGER_ROLES). */
export function canViewDeletedIdeas(user: CurrentUser): boolean {
  return hasAnyRole(user, MANAGER_ROLES);
}

/**
 * Tác giả tự sửa bài khi còn `pending` và chưa xóa mềm.
 * Chỉ dùng để ẩn/hiện nút; API vẫn kiểm tra lại.
 */
export function canEditIdea(user: CurrentUser, idea: IdeaView): boolean {
  return idea.author.id === user.id && idea.status === "pending" && idea.deletedAt === null;
}

/**
 * Người duyệt phạm vi tương ứng khi bài chưa xóa mềm:
 * - Bài toàn chuỗi (`branch === null`): chỉ chủ chuỗi / quản lý toàn chuỗi.
 * - Bài theo chi nhánh: quản lý toàn chuỗi hoặc `branch_manager` đúng chi nhánh đó.
 */
export function canModerateIdea(user: CurrentUser, idea: IdeaView): boolean {
  if (idea.deletedAt !== null) return false;
  if (idea.branch === null) return isChainManager(user);
  return hasRoleAt(user, MANAGER_ROLES, idea.branch.id);
}

/**
 * Các chi nhánh user có vai trò trong STAFF_ROLES:
 * - Vai trò toàn chuỗi (`branch === null`): tất cả chi nhánh đang hoạt động.
 * - Vai trò theo chi nhánh: chỉ những chi nhánh được phân công (lọc từ danh sách chi nhánh đang hoạt động,
 *   fallback về thông tin chi nhánh trong `user.roles` nếu danh sách đang tải).
 */
export function accessibleStaffBranches(user: CurrentUser, activeBranches: Branch[] | undefined): IdeaBranchRef[] {
  const staffRoles = user.roles.filter((r) => STAFF_ROLES.includes(r.role));
  const hasChainStaff = staffRoles.some((r) => r.branch === null);
  if (hasChainStaff) {
    return (activeBranches ?? []).map((b) => ({ id: b.id, code: b.code, name: b.name }));
  }

  const assignedIds = new Set(staffRoles.flatMap((r) => (r.branch ? [r.branch.id] : [])));
  if (activeBranches) {
    return activeBranches
      .filter((b) => assignedIds.has(b.id))
      .map((b) => ({ id: b.id, code: b.code, name: b.name }));
  }

  const fallback = new Map<string, IdeaBranchRef>();
  for (const r of staffRoles) {
    if (r.branch && !fallback.has(r.branch.id)) {
      fallback.set(r.branch.id, r.branch);
    }
  }
  return [...fallback.values()];
}

export function formatIdeaScope(branch: IdeaBranchRef | null): string {
  return branch ? `[${branch.code}] ${branch.name}` : "Toàn chuỗi";
}

export function formatIdeaScopeShort(branch: IdeaBranchRef | null): string {
  return branch ? branch.code : "Toàn chuỗi";
}

export function formatIdeaUser(user: IdeaUserRef | null | undefined): string {
  if (!user) return "—";
  if (user.fullName && user.fullName.trim()) {
    return user.fullName.trim();
  }
  return user.memberCode || user.id.slice(0, 8);
}
