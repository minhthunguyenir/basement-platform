import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isUuid } from '../common/uuid';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser, AuthUserRole } from './auth.types';

const roleSelect = {
  where: { deleted_at: null },
  select: { role: true, branches: { select: { id: true, code: true, name: true } } },
  orderBy: [{ role: 'asc' }, { branch_id: 'asc' }],
} satisfies Prisma.users$user_rolesArgs;

type RoleRow = Prisma.user_rolesGetPayload<{ select: typeof roleSelect.select }>;

const toRoles = (rows: RoleRow[]): AuthUserRole[] => rows.map((row) => ({ role: row.role, branch: row.branches }));

/** Đọc người dùng và vai trò của chính họ, dưới RLS (policy *_select_self). */
@Injectable()
export class AuthUsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Người dùng còn hoạt động (chưa xóa mềm, không phải khách vãng lai) kèm vai trò, hoặc `null`.
   * Một giao dịch: thêm một SELECT user_roles, không mở giao dịch mới.
   */
  async findActiveUser(organizationId: string, userId: string): Promise<AuthUser | null> {
    if (!isUuid(organizationId) || !isUuid(userId)) {
      return null;
    }
    const user = await this.prisma.withContext({ organizationId, userId }, (tx) =>
      tx.users.findFirst({
        where: { id: userId, organization_id: organizationId, deleted_at: null, is_guest: false },
        select: {
          id: true,
          organization_id: true,
          full_name: true,
          email: true,
          phone: true,
          member_code: true,
          user_roles: roleSelect,
        },
      }),
    );
    if (!user) {
      return null;
    }
    return {
      id: user.id,
      organizationId: user.organization_id,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      memberCode: user.member_code,
      roles: toRoles(user.user_roles),
    };
  }

  /**
   * Các vai trò còn hiệu lực của người dùng. Người dùng của request (từ @CurrentUser()) đã có sẵn
   * `roles` nên không truy vấn lại; chỉ đọc DB khi `roles` chưa được nạp.
   */
  async findRoles(user: AuthUser): Promise<AuthUserRole[]> {
    if (user.roles) {
      return user.roles;
    }
    const rows = await this.prisma.withContext({ organizationId: user.organizationId, userId: user.id }, (tx) =>
      tx.user_roles.findMany({ ...roleSelect, where: { ...roleSelect.where, user_id: user.id } }),
    );
    return toRoles(rows);
  }
}
