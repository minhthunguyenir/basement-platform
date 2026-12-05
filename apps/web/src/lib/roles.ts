import type { CurrentUser, UserRoleName } from "@/types/auth";

export const ROLE_LABELS: Record<UserRoleName, string> = {
  owner: "Chủ chuỗi",
  branch_manager: "Quản lý chi nhánh",
  staff: "Nhân viên",
  customer: "Khách hàng",
};

export const STAFF_ROLES: readonly UserRoleName[] = ["owner", "branch_manager", "staff"];
export const MANAGER_ROLES: readonly UserRoleName[] = ["owner", "branch_manager"];

/**
 * Các hàm dưới đây CHỈ để ẩn/hiện nút trên giao diện. Quyền thật do API (guard) và PostgreSQL RLS quyết định;
 * người dùng sửa được mọi thứ trong trình duyệt (FRONTEND_RULES mục 3).
 */
export function hasAnyRole(user: CurrentUser | undefined, roles: readonly UserRoleName[]): boolean {
  return (user?.roles ?? []).some((r) => roles.includes(r.role));
}

export function isOwner(user: CurrentUser | undefined): boolean {
  return hasAnyRole(user, ["owner"]);
}

/**
 * Có một trong `roles` tại chi nhánh `branchId`: vai trò toàn chuỗi (branch null) dùng được ở mọi chi nhánh.
 * Cùng quy tắc với API (branchRoleDenial) và DB (app.can_manage_branch).
 */
export function hasRoleAt(user: CurrentUser | undefined, roles: readonly UserRoleName[], branchId: string): boolean {
  return (user?.roles ?? []).some((r) => roles.includes(r.role) && (r.branch === null || r.branch.id === branchId));
}

/** "chủ chuỗi, quản lý chi nhánh hoặc nhân viên". */
export function describeRoles(roles: readonly UserRoleName[]): string {
  const labels = roles.map((role) => ROLE_LABELS[role].toLowerCase());
  return labels.length <= 1 ? (labels[0] ?? "") : `${labels.slice(0, -1).join(", ")} hoặc ${labels.at(-1)}`;
}

/** Thứ tự ưu tiên khi chỉ hiện một vai trò (góc phải thanh trên). */
const ROLE_PRIORITY: readonly UserRoleName[] = ["owner", "branch_manager", "staff", "customer"];

/** Vai trò cao nhất kèm mã chi nhánh, vd. "Quản lý chi nhánh · HCM"; có thêm vai trò khác thì ghi "+n". */
export function primaryRoleLabel(user: CurrentUser): string {
  const sorted = [...user.roles].sort((a, b) => ROLE_PRIORITY.indexOf(a.role) - ROLE_PRIORITY.indexOf(b.role));
  const top = sorted[0];
  if (!top) return "Chưa có vai trò";
  const label = top.branch ? `${ROLE_LABELS[top.role]} · ${top.branch.code}` : ROLE_LABELS[top.role];
  return sorted.length > 1 ? `${label} +${sorted.length - 1}` : label;
}
