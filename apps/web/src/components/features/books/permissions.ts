import type { CurrentUser } from "@/types/auth";

/** Thể loại chuẩn đã seed (apps/api/scripts/fetch-books.ts). */
export const STANDARD_CATEGORIES = [
  "Công nghệ thông tin",
  "Khoa học & Xã hội",
  "Thiết kế & Kiến trúc",
  "Văn học",
  "Kinh tế & Quản trị",
  "Tâm lý & Kỹ năng",
] as const;

export interface BookPermissions {
  /** Được thêm/sửa/xóa (chỉ owner và branch_manager; staff chỉ xem). */
  canManage: boolean;
  /** Owner / vai trò cấp chuỗi: sửa/xóa mọi đầu sách. */
  isOwner: boolean;
  /** Chi nhánh được phép thao tác bản sao (manager). Owner thao tác mọi chi nhánh, xem canManageBranch(). */
  managedBranchIds: string[];
}

export function getBookPermissions(user: CurrentUser | undefined): BookPermissions {
  const managerRoles = (user?.roles ?? []).filter((r) => r.role === "owner" || r.role === "branch_manager");
  if (managerRoles.length === 0) return { canManage: false, isOwner: false, managedBranchIds: [] };
  if (managerRoles.some((r) => r.role === "owner")) {
    return { canManage: true, isOwner: true, managedBranchIds: [] };
  }
  const ids = managerRoles.flatMap((r) => (r.branch ? [r.branch.id] : []));
  return { canManage: true, isOwner: false, managedBranchIds: Array.from(new Set(ids)) };
}

/** Được thêm/sửa/xóa bản sao tại chi nhánh `branchId`: owner mọi chi nhánh, manager chi nhánh mình. */
export function canManageBranch(permissions: BookPermissions, branchId: string): boolean {
  return permissions.canManage && (permissions.isOwner || permissions.managedBranchIds.includes(branchId));
}

/** Manager chỉ sửa/xóa đầu sách khi mọi bản sao đều thuộc chi nhánh của mình. */
export function canModifyBook(permissions: BookPermissions, stockBranchIds: string[]): boolean {
  if (!permissions.canManage) return false;
  if (permissions.isOwner) return true;
  return stockBranchIds.every((id) => permissions.managedBranchIds.includes(id));
}

export const STATUS_LABELS = {
  available: "Sẵn sàng",
  on_loan: "Đang mượn",
  damaged: "Hư hỏng",
  lost: "Thất lạc",
} as const;
