import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { MANAGER_ROLES, STAFF_ROLES, type Role } from '../authorization/roles';
import type { Audience, AnnouncementStatus } from './announcements.schemas';

type Where = Prisma.announcementsWhereInput;

const rolesIn = (user: AuthUser, required: readonly Role[]) => (user.roles ?? []).filter((r) => required.includes(r.role));

/** Có vai trò nhân viên trở lên (giống app.is_staff()): người đọc nhận bài staff/all, không nhận bài customers. */
export function isStaffReader(user: AuthUser): boolean {
  return rolesIn(user, STAFF_ROLES).length > 0;
}

/** Có vai trò quản lý toàn chuỗi (chủ chuỗi hoặc quản lý có branch NULL): soạn được bài toàn chuỗi. */
export function isChainManager(user: AuthUser): boolean {
  return rolesIn(user, MANAGER_ROLES).some((r) => r.branch === null);
}

/** Đối tượng người đọc nhận được, khớp policy announcements_select_reader. */
export function readerAudiences(user: AuthUser): Audience[] {
  return isStaffReader(user) ? ['staff', 'all'] : ['customers', 'all'];
}

/**
 * Điều kiện "người đọc thấy" (bảng tin, chuông, đánh dấu đã đọc).
 *
 * Phải lặp lại ở API dù RLS đã có policy announcements_select_reader: các policy SELECT được OR với nhau, nên chủ
 * chuỗi/quản lý còn khớp announcements_select_manager và sẽ thấy cả bài đã lên lịch, hết hạn, đã xóa, bài chỉ
 * dành cho khách. Nhân viên chỉ nhận bài toàn chuỗi + bài chi nhánh mình (RLS cũng kiểm tra lại).
 * Khách nhận bài dành cho khách của mọi chi nhánh (đúng thiết kế RLS); giao diện gắn nhãn chi nhánh.
 */
export function readerWhere(user: AuthUser, now: Date): Where {
  const conditions: Where[] = [
    { deleted_at: null },
    { publish_at: { lte: now } },
    { OR: [{ expires_at: null }, { expires_at: { gt: now } }] },
    { audience: { in: readerAudiences(user) } },
  ];
  const staffRoles = rolesIn(user, STAFF_ROLES);
  if (staffRoles.length > 0 && !staffRoles.some((r) => r.branch === null)) {
    const branchIds = staffRoles.flatMap((r) => (r.branch ? [r.branch.id] : []));
    conditions.push({ OR: [{ branch_id: null }, { branch_id: { in: branchIds } }] });
  }
  return { AND: conditions };
}

/** Lọc bảng tin theo chi nhánh đang xem: bài của chi nhánh đó + bài toàn chuỗi (áp dụng cho mọi chi nhánh). */
export function feedBranchWhere(branchId: string | undefined): Where {
  return branchId ? { OR: [{ branch_id: null }, { branch_id: branchId }] } : {};
}

/**
 * Phạm vi người soạn quản lý được (giống app.can_manage_branch): vai trò toàn chuỗi thấy hết; quản lý chi nhánh chỉ
 * bài của chi nhánh mình. Cần lọc ở API vì quản lý chi nhánh còn khớp policy người đọc (bài toàn chuỗi staff/all),
 * mà các bài đó họ không sửa được.
 */
export function manageScopeWhere(user: AuthUser): Where {
  const managerRoles = rolesIn(user, MANAGER_ROLES);
  if (managerRoles.some((r) => r.branch === null)) {
    return {};
  }
  return { branch_id: { in: managerRoles.flatMap((r) => (r.branch ? [r.branch.id] : [])) } };
}

/** Lọc theo trạng thái trên trang quản lý. */
export function statusWhere(status: AnnouncementStatus, now: Date): Where {
  switch (status) {
    case 'active':
      return { deleted_at: null, publish_at: { lte: now }, OR: [{ expires_at: null }, { expires_at: { gt: now } }] };
    case 'scheduled':
      return { deleted_at: null, publish_at: { gt: now } };
    case 'expired':
      return { deleted_at: null, expires_at: { lte: now } };
    case 'deleted':
      return { deleted_at: { not: null } };
  }
}

/** Trạng thái của một bài tại thời điểm `now` (cùng quy tắc với statusWhere). */
export function statusOf(
  row: { publish_at: Date; expires_at: Date | null; deleted_at: Date | null },
  now: Date,
): AnnouncementStatus {
  if (row.deleted_at) {
    return 'deleted';
  }
  if (row.publish_at > now) {
    return 'scheduled';
  }
  if (row.expires_at && row.expires_at <= now) {
    return 'expired';
  }
  return 'active';
}

/** Bài ghim lên đầu, rồi bài mới đăng trước. */
export const FEED_ORDER: Prisma.announcementsOrderByWithRelationInput[] = [
  { is_pinned: 'desc' },
  { publish_at: 'desc' },
  { created_at: 'desc' },
];
