import { applyDecorators, type ExecutionContext } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { ApiForbiddenResponse } from '@nestjs/swagger';
import { BranchRolePolicy } from './branch-role.policy';
import { describeRoles, type Role } from './roles';

export interface RequireRoleOptions {
  /** Tên route param chứa id chi nhánh, ví dụ `'branchId'`. Guard chỉ cho qua người có vai trò ở chi nhánh đó. */
  branchParam?: string;
  /**
   * Route không có param chi nhánh, chi nhánh nằm ở bản ghi đích (ví dụ `'phiên ngồi'`). Guard chỉ kiểm tra
   * "có vai trò ở đâu đó"; service PHẢI tự gọi `authorize(BranchRolePolicy, 'has', …, row.branch_id)` sau khi
   * tải bản ghi. Tùy chọn này chỉ để ghi vào Swagger.
   */
  recordBranch?: string;
}

function branchFromParam(context: ExecutionContext, name: string): string {
  const value = context.switchToHttp().getRequest<{ params?: Record<string, string> }>().params?.[name];
  if (typeof value !== 'string') {
    // Khai báo sai tên param: báo lỗi 500 thay vì lặng lẽ bỏ qua kiểm tra chi nhánh.
    throw new Error(`@RequireRole: route không có param '${name}'`);
  }
  return value;
}

/**
 * Route cần một trong các vai trò `roles`. Vai trò toàn chuỗi (owner, hoặc vai trò có branch NULL) qua được mọi
 * chi nhánh; vai trò khác chỉ qua chi nhánh của mình. Bị từ chối: 403 kèm lý do tiếng Việt. Swagger ghi rõ 403.
 *
 * Đây chỉ là lớp chặn sớm ở API. RLS trong PostgreSQL vẫn là lớp bảo vệ chính.
 *
 * @example
 * @RequireRole(STAFF_ROLES, { branchParam: 'branchId' })   // POST branches/:branchId/seat-sessions
 * @RequireRole(STAFF_ROLES, { recordBranch: 'phiên ngồi' }) // POST seat-sessions/:id/check-out
 */
export function RequireRole(roles: readonly Role[], options: RequireRoleOptions = {}) {
  const { branchParam, recordBranch } = options;
  const needed = `Cần vai trò ${describeRoles(roles)}`;
  const where = branchParam
    ? ` tại chi nhánh \`${branchParam}\``
    : recordBranch
      ? ` tại chi nhánh của ${recordBranch}`
      : '';
  return applyDecorators(
    Can(
      BranchRolePolicy,
      'has',
      (context) => [roles, branchParam ? branchFromParam(context, branchParam) : undefined] as const,
    ),
    ApiForbiddenResponse({
      description: `${needed}${where}. Vai trò toàn chuỗi (chủ chuỗi, hoặc vai trò không gắn chi nhánh) được ở mọi chi nhánh.`,
    }),
  );
}
