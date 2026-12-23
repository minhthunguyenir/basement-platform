import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { hasChainWideRole, MANAGER_ROLES, STAFF_ROLES, type Role } from '../authorization/roles';
import type { IdeaStatus, ListIdeasQuery } from './ideas.schemas';

const rolesIn = (user: AuthUser, required: readonly Role[]) =>
  (user.roles ?? []).filter((r) => required.includes(r.role));

/** Vai trò quản lý toàn chuỗi (chủ chuỗi hoặc branch_manager có branch = null): duyệt được bài toàn chuỗi. */
export function isChainManager(user: AuthUser): boolean {
  return hasChainWideRole(user.roles ?? [], MANAGER_ROLES);
}

/**
 * Điều kiện xem bài ý tưởng ở tầng ứng dụng, phản chiếu 1:1 `org_isolation` + `ideas_select` trong `03_rls.sql`:
 * - Phải có vai trò trong `STAFF_ROLES` (`app.is_staff()`), ngược lại trả điều kiện rỗng (fail-closed).
 * - Chỉ thấy bài cùng `organization_id`.
 * - Phạm vi chi nhánh: vai trò toàn chuỗi thấy mọi chi nhánh; ngược lại chỉ thấy bài toàn chuỗi (`branch_id IS NULL`)
 *   + bài thuộc các chi nhánh có vai trò trong `STAFF_ROLES` (gồm cả `branch_manager` và `staff`).
 * - Bài `pending` của người khác và bài đã xóa mềm (`deleted_at IS NOT NULL`) chỉ hiện với người quản lý phạm vi đó
 *   (`app.can_manage_branch(branch_id)`); riêng `branch_manager` theo chi nhánh KHÔNG quản lý `branch_id IS NULL`.
 */
export function visibleIdeasWhere(user: AuthUser): Prisma.ideasWhereInput {
  const staffRoles = rolesIn(user, STAFF_ROLES);
  if (staffRoles.length === 0) {
    return { id: { in: [] } };
  }

  const conditions: Prisma.ideasWhereInput[] = [{ organization_id: user.organizationId }];

  const hasChainStaff = staffRoles.some((r) => r.branch === null);
  if (!hasChainStaff) {
    const staffBranchIds = [...new Set(staffRoles.flatMap((r) => (r.branch ? [r.branch.id] : [])))];
    conditions.push(
      staffBranchIds.length > 0
        ? { OR: [{ branch_id: null }, { branch_id: { in: staffBranchIds } }] }
        : { branch_id: null },
    );
  }

  const managerRoles = rolesIn(user, MANAGER_ROLES);
  const hasChainManager = managerRoles.some((r) => r.branch === null);
  if (!hasChainManager) {
    const nonManagerVisibility: Prisma.ideasWhereInput = {
      deleted_at: null,
      OR: [{ status: { not: 'pending' } }, { author_id: user.id }],
    };
    const managedBranchIds = [...new Set(managerRoles.flatMap((r) => (r.branch ? [r.branch.id] : [])))];
    if (managedBranchIds.length > 0) {
      conditions.push({
        OR: [{ branch_id: { in: managedBranchIds } }, nonManagerVisibility],
      });
    } else {
      conditions.push(nonManagerVisibility);
    }
  }

  return { AND: conditions };
}

/**
 * Gán cặp `(resolved_by, resolved_at)` khớp nguyên văn:
 * - `chk_ideas_resolved`: `status <> 'resolved' OR (resolved_by IS NOT NULL AND resolved_at IS NOT NULL)`
 * - `chk_ideas_unresolved`: `status = 'resolved' OR (resolved_by IS NULL AND resolved_at IS NULL)`
 */
export function resolutionUpdateForStatus(
  status: IdeaStatus,
  moderatorId: string,
  now: Date,
): {
  status: IdeaStatus;
  resolved_by: string | null;
  resolved_at: Date | null;
} {
  if (status === 'resolved') {
    return { status, resolved_by: moderatorId, resolved_at: now };
  }
  return { status, resolved_by: null, resolved_at: null };
}

/** Xây điều kiện lọc cho `GET /ideas`; quyền xem theo role/branch do RLS quyết định. */
export function listIdeasWhere(query: ListIdeasQuery): Prisma.ideasWhereInput {
  const where: Prisma.ideasWhereInput = {};
  if (query.status) {
    where.status = query.status;
  }
  if (query.branchId === 'chain' || query.branchId === 'null') {
    where.branch_id = null;
  } else if (query.branchId) {
    where.branch_id = query.branchId;
  }
  if (!query.includeDeleted) {
    where.deleted_at = null;
  }
  return where;
}

function extractPgCode(error: unknown): string | undefined {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const meta = error.meta as { code?: unknown } | undefined;
    if (typeof meta?.code === 'string') {
      return meta.code;
    }
  }
  if (error && typeof error === 'object') {
    const record = error as { code?: unknown; cause?: { code?: unknown }; message?: unknown };
    if (typeof record.cause?.code === 'string') {
      return record.cause.code;
    }
    if (typeof record.message === 'string') {
      if (record.message.includes('42501') || record.message.includes('row-level security policy')) {
        return '42501';
      }
      if (record.message.includes('23514') || record.message.includes('violates check constraint')) {
        return '23514';
      }
    }
  }
  return undefined;
}

/** Chuyển lỗi Prisma/PostgreSQL (RLS, CHECK, FK, not found) thành HttpException sạch. */
export function mapIdeaPersistenceError(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  const pgCode = extractPgCode(error);
  if (pgCode === '42501') {
    throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này trên bài ý tưởng.');
  }
  if (pgCode === '23514') {
    throw new BadRequestException('Dữ liệu vi phạm ràng buộc trạng thái của bài ý tưởng.');
  }
  if (pgCode === '23503') {
    throw new BadRequestException('Tham chiếu chi nhánh hoặc người dùng không hợp lệ.');
  }
  if (pgCode === '23505') {
    throw new ConflictException('Dữ liệu bài ý tưởng bị xung đột.');
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2025') {
      throw new NotFoundException('Không tìm thấy bài ý tưởng.');
    }
    if (error.code === 'P2003') {
      throw new BadRequestException('Tham chiếu chi nhánh hoặc người dùng không hợp lệ.');
    }
    if (error.code === 'P2002') {
      throw new ConflictException('Dữ liệu bài ý tưởng bị xung đột.');
    }
  }
  throw error;
}
