import type { CurrentUser } from "@/types/auth";

export const BRANCHES = [
  { id: "00000000-0000-4000-b000-000000000001", code: "HCM", name: "TP.HCM" },
  { id: "00000000-0000-4000-b000-000000000002", code: "DAD", name: "Đà Nẵng" },
  { id: "00000000-0000-4000-b000-000000000003", code: "VCA", name: "Cần Thơ" },
] as const;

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
  /** Được thêm/sửa/xóa đầu sách (owner, branch_manager, staff). */
  canManage: boolean;
  /** Chi nhánh được phép thao tác bản sao. */
  managedBranchIds: string[];
}

export function getBookPermissions(user: CurrentUser | undefined): BookPermissions {
  const staffRoles = (user?.roles ?? []).filter((r) => r.role !== "customer");
  if (staffRoles.length === 0) return { canManage: false, managedBranchIds: [] };
  if (staffRoles.some((r) => r.role === "owner" || r.branch === null)) {
    return { canManage: true, managedBranchIds: BRANCHES.map((b) => b.id) };
  }
  const ids = staffRoles.flatMap((r) => (r.branch ? [r.branch.id] : []));
  return { canManage: true, managedBranchIds: Array.from(new Set(ids)) };
}

export const STATUS_LABELS = {
  available: "Sẵn sàng",
  on_loan: "Đang mượn",
  damaged: "Hư hỏng",
  lost: "Thất lạc",
} as const;
