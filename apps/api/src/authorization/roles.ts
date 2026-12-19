import type { AuthUserRole } from '../auth/auth.types';

export type Role = AuthUserRole['role'];

/** Người làm việc tại quầy: nhân viên, quản lý chi nhánh, chủ chuỗi (giống app.can_access_branch). */
export const STAFF_ROLES = ['owner', 'branch_manager', 'staff'] as const satisfies readonly Role[];

/** Người quản lý: quản lý chi nhánh, chủ chuỗi (giống app.can_manage_branch). */
export const MANAGER_ROLES = ['owner', 'branch_manager'] as const satisfies readonly Role[];

/** Chỉ chủ chuỗi (giống app.is_owner()). */
export const OWNER_ROLES = ['owner'] as const satisfies readonly Role[];

const ROLE_LABELS: Record<Role, string> = {
  owner: 'chủ chuỗi',
  branch_manager: 'quản lý chi nhánh',
  staff: 'nhân viên',
  customer: 'khách hàng',
};

/** "chủ chuỗi, quản lý chi nhánh hoặc nhân viên". */
export function describeRoles(required: readonly Role[]): string {
  const labels = required.map((role) => ROLE_LABELS[role]);
  return labels.length <= 1 ? (labels[0] ?? '') : `${labels.slice(0, -1).join(', ')} hoặc ${labels.at(-1)}`;
}

/** Có một vai trò trong `required` ở cấp toàn chuỗi (owner hoặc vai trò có branch NULL; `customer` không tính nếu không yêu cầu). */
export function hasChainWideRole(roles: readonly AuthUserRole[], required: readonly Role[]): boolean {
  return roles.some((r) => required.includes(r.role) && r.branch === null);
}

/**
 * Lý do từ chối (tiếng Việt), hoặc `null` nếu được phép.
 *
 * Chỉ xét các vai trò nằm trong `required`:
 * - không truyền `branchId`: có một vai trò phù hợp ở bất kỳ đâu là đủ;
 * - có `branchId`: vai trò phù hợp phải là toàn chuỗi (`branch` = null, gồm owner) hoặc ở đúng chi nhánh đó.
 *
 * Vai trò `customer` cũng có `branch` = null nhưng chỉ được tính khi `required` có `customer`.
 * Cùng quy tắc với app.can_access_branch()/app.can_manage_branch() trong DB; RLS vẫn kiểm tra lại.
 */
export function branchRoleDenial(roles: readonly AuthUserRole[], required: readonly Role[], branchId?: string): string | null {
  const matching = roles.filter((r) => required.includes(r.role));
  const needed = describeRoles(required);
  if (matching.length === 0) {
    return `Thao tác này cần vai trò ${needed}.`;
  }
  if (branchId === undefined || matching.some((r) => r.branch === null || r.branch.id === branchId)) {
    return null;
  }
  return `Bạn không có vai trò ${needed} tại chi nhánh này.`;
}
