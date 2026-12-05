import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { PasswordService } from '../auth/password.service';
import { RlsContextService } from '../auth/rls-context.service';
import { BranchRolePolicy } from '../authorization/branch-role.policy';
import { MANAGER_ROLES, OWNER_ROLES, STAFF_ROLES } from '../authorization/roles';
import { generateMemberCode } from '../common/member-code';
import { isUniqueViolation } from '../common/prisma-errors';
import { accountSelect, toAccountView, type AccountView } from './account-view';
import type {
  CreateStaffAccountDto,
  GrantableRole,
  GrantRoleDto,
  ListAccountsQuery,
  ResetPasswordDto,
  UpdateAccountDto,
} from './accounts.schemas';

type Tx = Prisma.TransactionClient;

/** Số dòng tối đa của một lần liệt kê/tìm. */
export const ACCOUNT_LIST_LIMIT = 200;

/** Vai trò cần để cấp/thu `role`: quản lý chi nhánh chỉ được động vào vai trò staff (giống RLS user_roles_*_manager). */
export function rolesAllowedToManage(role: GrantableRole): readonly ('owner' | 'branch_manager')[] {
  return role === 'staff' ? MANAGER_ROLES : OWNER_ROLES;
}

/**
 * A. Quản lý tài khoản nhân viên, vai trò, khóa/mở khóa và đặt lại mật khẩu.
 *
 * Phân quyền: guard @RequireRole ở controller chặn trước; service kiểm tra thêm các luật phụ thuộc dữ liệu
 * (vai trò cần cấp/thu, chi nhánh của bản ghi vai trò); RLS là lớp chính:
 * - users: quản lý tạo được tài khoản (users_insert_manager), nhưng chỉ chủ chuỗi sửa/khóa/đặt lại
 *   mật khẩu tài khoản không phải khách vãng lai (users_update_owner). Quản lý muốn "khóa" nhân viên thì
 *   thu vai trò staff: có hiệu lực ngay ở request kế tiếp (JwtAuth đọc lại vai trò mỗi request).
 * - user_roles: chủ chuỗi cấp/thu mọi vai trò; quản lý chỉ vai trò staff tại chi nhánh mình.
 *
 * Khóa tài khoản = xóa mềm (deleted_at): JwtAuth trả 401 ngay request kế tiếp, login_lookup bỏ qua.
 * Đặt lại/đổi mật khẩu thì token cũ vẫn dùng được đến khi hết hạn (không thu hồi được token).
 */
@Injectable()
export class AccountsService {
  constructor(
    private readonly rls: RlsContextService,
    private readonly passwords: PasswordService,
    private readonly authorization: AuthorizationService,
  ) {}

  async list(query: ListAccountsQuery): Promise<AccountView[]> {
    const where: Prisma.usersWhereInput = query.q
      ? {
          is_guest: false,
          OR: [
            { full_name: { contains: query.q, mode: 'insensitive' } },
            { email: { contains: query.q, mode: 'insensitive' } },
            { phone: { contains: query.q } },
            { member_code: { equals: query.q, mode: 'insensitive' } },
          ],
        }
      : {
          is_guest: false,
          user_roles: {
            some: {
              deleted_at: null,
              role: { in: [...STAFF_ROLES] },
              ...(query.branchId ? { branch_id: query.branchId } : {}),
            },
          },
        };
    const rows = await this.rls.run((tx) =>
      tx.users.findMany({
        where,
        orderBy: [{ full_name: 'asc' }, { created_at: 'asc' }],
        take: ACCOUNT_LIST_LIMIT,
        select: accountSelect,
      }),
    );
    return rows.map(toAccountView);
  }

  /** Tạo tài khoản nhân viên (hoặc quản lý, nếu là chủ chuỗi) tại chi nhánh, trong một giao dịch. */
  async createStaff(user: AuthUser, branchId: string, dto: CreateStaffAccountDto): Promise<AccountView> {
    await this.authorization.authorize(BranchRolePolicy, 'has', user, rolesAllowedToManage(dto.role), branchId);
    await this.rls.run(async (tx) => {
      await this.assertBranchActive(tx, branchId);
      await this.assertContactFree(tx, dto.phone, dto.email);
    });
    const passwordHash = await this.passwords.hash(dto.password);
    try {
      const row = await this.rls.run(async (tx) => {
        const created = await tx.users.create({
          data: {
            organization_id: user.organizationId,
            full_name: dto.fullName,
            phone: dto.phone ?? null,
            email: dto.email ?? null,
            password_hash: passwordHash,
            member_code: generateMemberCode(),
            is_guest: false,
          },
          select: { id: true },
        });
        await tx.user_roles.create({
          data: { organization_id: user.organizationId, user_id: created.id, branch_id: branchId, role: dto.role },
          select: { id: true },
        });
        return tx.users.findFirstOrThrow({ where: { id: created.id }, select: accountSelect });
      });
      return toAccountView(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Số điện thoại hoặc email đã được dùng cho một tài khoản khác.');
      }
      throw error;
    }
  }

  /** Cấp vai trò tại chi nhánh cho một tài khoản đã có (vd. khách hàng được nhận làm nhân viên). */
  async grantRole(user: AuthUser, branchId: string, dto: GrantRoleDto): Promise<AccountView> {
    await this.authorization.authorize(BranchRolePolicy, 'has', user, rolesAllowedToManage(dto.role), branchId);
    try {
      const row = await this.rls.run(async (tx) => {
        await this.assertBranchActive(tx, branchId);
        const target = await tx.users.findFirst({
          where: { id: dto.userId, deleted_at: null, is_guest: false },
          select: { id: true },
        });
        if (!target) {
          throw new NotFoundException('Không tìm thấy tài khoản (khách vãng lai chưa có tài khoản thì không cấp vai trò được).');
        }
        await tx.user_roles.create({
          data: { organization_id: user.organizationId, user_id: target.id, branch_id: branchId, role: dto.role },
          select: { id: true },
        });
        return tx.users.findFirstOrThrow({ where: { id: target.id }, select: accountSelect });
      });
      return toAccountView(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Tài khoản đã có vai trò này tại chi nhánh này.');
      }
      throw error;
    }
  }

  /** Thu hồi một vai trò (xóa mềm dòng user_roles). Chi nhánh lấy từ bản ghi vai trò. */
  async revokeRole(user: AuthUser, roleId: string): Promise<AccountView> {
    const row = await this.rls.run(async (tx) => {
      // RLS: quản lý chỉ thấy vai trò tại chi nhánh mình; không thấy thì 404.
      const role = await tx.user_roles.findFirst({
        where: { id: roleId, deleted_at: null },
        select: { user_id: true, role: true, branch_id: true },
      });
      if (!role) {
        throw new NotFoundException('Không tìm thấy vai trò.');
      }
      if (role.role === 'owner' || role.role === 'customer') {
        throw new BadRequestException('Chỉ thu hồi được vai trò nhân viên hoặc quản lý chi nhánh.');
      }
      await this.authorization.authorize(
        BranchRolePolicy,
        'has',
        user,
        rolesAllowedToManage(role.role),
        role.branch_id ?? undefined,
      );
      const { count } = await tx.user_roles.updateMany({
        where: { id: roleId, deleted_at: null },
        data: { deleted_at: await this.dbNow(tx) },
      });
      if (count === 0) {
        throw new NotFoundException('Không tìm thấy vai trò.');
      }
      return tx.users.findFirstOrThrow({ where: { id: role.user_id }, select: accountSelect });
    });
    return toAccountView(row);
  }

  /** Chủ chuỗi sửa họ tên, SĐT, email của tài khoản đang hoạt động. */
  async update(accountId: string, dto: UpdateAccountDto): Promise<AccountView> {
    try {
      const row = await this.rls.run(async (tx) => {
        const current = await this.findActiveAccount(tx, accountId);
        const phone = dto.phone === undefined ? current.phone : dto.phone;
        const email = dto.email === undefined ? current.email : dto.email;
        if (!phone && !email) {
          throw new BadRequestException('Tài khoản phải còn số điện thoại hoặc email để đăng nhập.');
        }
        await this.assertContactFree(tx, dto.phone ?? undefined, dto.email ?? undefined, accountId);
        await this.updateActiveAccount(tx, accountId, { full_name: dto.fullName, phone: dto.phone, email: dto.email });
        return tx.users.findFirstOrThrow({ where: { id: accountId }, select: accountSelect });
      });
      return toAccountView(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Số điện thoại hoặc email đã được dùng cho một tài khoản khác.');
      }
      throw error;
    }
  }

  /** Khóa tài khoản (xóa mềm). Không tự khóa mình; khách đang có phiên ngồi mở thì 409. */
  async lock(user: AuthUser, accountId: string): Promise<AccountView> {
    if (accountId === user.id) {
      throw new ConflictException('Không thể tự khóa tài khoản của mình.');
    }
    const row = await this.rls.run(async (tx) => {
      await this.findActiveAccount(tx, accountId);
      const [open] = await tx.$queryRaw<{ branch_id: string }[]>`
        SELECT branch_id FROM app.customer_active_session(${accountId}::uuid)`;
      if (open) {
        throw new ConflictException('Người này đang có phiên ngồi mở. Check-out trước rồi mới khóa.');
      }
      await this.updateActiveAccount(tx, accountId, { deleted_at: await this.dbNow(tx) });
      return tx.users.findFirstOrThrow({ where: { id: accountId }, select: accountSelect });
    });
    return toAccountView(row);
  }

  /** Mở khóa. SĐT/email/mã thành viên đã bị tài khoản khác dùng trong lúc khóa thì 409. */
  async unlock(accountId: string): Promise<AccountView> {
    try {
      const row = await this.rls.run(async (tx) => {
        const { count } = await tx.users.updateMany({
          where: { id: accountId, is_guest: false, deleted_at: { not: null } },
          data: { deleted_at: null },
        });
        if (count === 0) {
          throw new NotFoundException('Không tìm thấy tài khoản đã khóa.');
        }
        return tx.users.findFirstOrThrow({ where: { id: accountId }, select: accountSelect });
      });
      return toAccountView(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Số điện thoại, email hoặc mã thành viên của tài khoản này đã được tài khoản khác dùng. Sửa tài khoản kia trước.',
        );
      }
      throw error;
    }
  }

  /** Chủ chuỗi đặt mật khẩu mới cho người khác (người dùng tự đổi mật khẩu của mình ở /auth/change-password). */
  async resetPassword(user: AuthUser, accountId: string, dto: ResetPasswordDto): Promise<void> {
    if (accountId === user.id) {
      throw new BadRequestException('Đổi mật khẩu của chính mình ở trang Đổi mật khẩu.');
    }
    await this.rls.run((tx) => this.findActiveAccount(tx, accountId));
    const passwordHash = await this.passwords.hash(dto.password);
    await this.rls.run((tx) => this.updateActiveAccount(tx, accountId, { password_hash: passwordHash }));
  }

  private async assertBranchActive(tx: Tx, branchId: string): Promise<void> {
    const branch = await tx.branches.findFirst({ where: { id: branchId, deleted_at: null }, select: { id: true } });
    if (!branch) {
      throw new NotFoundException('Không tìm thấy chi nhánh.');
    }
  }

  /** Báo rõ SĐT/email đã có người dùng (unique index vẫn chặn khi hai yêu cầu chạy cùng lúc). */
  private async assertContactFree(tx: Tx, phone?: string, email?: string, exceptId?: string): Promise<void> {
    const notSelf = exceptId ? { id: { not: exceptId } } : {};
    if (phone) {
      const taken = await tx.users.findFirst({
        where: { phone, deleted_at: null, ...notSelf },
        select: { is_guest: true },
      });
      if (taken) {
        throw new ConflictException(
          taken.is_guest
            ? 'Số điện thoại này đang là khách vãng lai. Tạo tài khoản khách cho số này ở quầy, rồi cấp vai trò.'
            : 'Số điện thoại này đã có tài khoản. Dùng "Cấp vai trò" cho tài khoản đó.',
        );
      }
    }
    if (email) {
      const taken = await tx.users.findFirst({
        where: { email: { equals: email, mode: 'insensitive' }, deleted_at: null, ...notSelf },
        select: { id: true },
      });
      if (taken) {
        throw new ConflictException('Email này đã có tài khoản. Dùng "Cấp vai trò" cho tài khoản đó.');
      }
    }
  }

  private async findActiveAccount(tx: Tx, accountId: string) {
    const account = await tx.users.findFirst({
      where: { id: accountId, deleted_at: null, is_guest: false },
      select: { id: true, phone: true, email: true },
    });
    if (!account) {
      throw new NotFoundException('Không tìm thấy tài khoản.');
    }
    return account;
  }

  /** UPDATE tài khoản đang hoạt động. RLS (users_update_owner) không cho thì không dòng nào đổi: 404. */
  private async updateActiveAccount(tx: Tx, accountId: string, data: Prisma.usersUpdateManyMutationInput) {
    const { count } = await tx.users.updateMany({
      where: { id: accountId, deleted_at: null, is_guest: false },
      data,
    });
    if (count === 0) {
      throw new NotFoundException('Không tìm thấy tài khoản.');
    }
  }

  private async dbNow(tx: Tx): Promise<Date> {
    const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
    return now;
  }
}
