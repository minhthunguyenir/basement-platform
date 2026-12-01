import { ForbiddenException } from '@nestjs/common';
import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth.types';
import { branchRoleDenial, type Role } from './roles';

/**
 * Kiểm tra vai trò theo chi nhánh, dùng chung cho mọi phân hệ.
 * - Trên route: qua `@RequireRole(...)` (require-role.decorator.ts).
 * - Trong service, khi chi nhánh nằm ở bản ghi vừa tải:
 *   `authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, row.branch_id)`.
 *
 * Vai trò đọc từ `user.roles` (JwtAuth.validate() đọc cùng lúc với người dùng), nên không truy vấn DB.
 */
@Policy()
export class BranchRolePolicy {
  /**
   * Người đã đăng nhập mà bị từ chối thì ném 403 kèm lý do tiếng Việt, vì lỗi mặc định của
   * @nestjs/authorization chỉ là "Forbidden". Hệ quả: đừng dùng `authorization.can()` với ability này
   * (nó sẽ ném thay vì trả false); khi cần true/false, gọi thẳng `branchRoleDenial()`.
   * Chưa đăng nhập thì trả false, để thư viện trả 401.
   */
  has(user: AuthUser | null, required: readonly Role[], branchId?: string): boolean {
    if (!user) {
      return false;
    }
    const denial = branchRoleDenial(user.roles ?? [], required, branchId);
    if (denial) {
      throw new ForbiddenException(denial);
    }
    return true;
  }
}
