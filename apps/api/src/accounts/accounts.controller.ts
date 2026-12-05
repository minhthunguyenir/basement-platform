import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { MANAGER_ROLES, OWNER_ROLES } from '../authorization/roles';
import { uuidSchema } from '../common/uuid-schema';
import {
  createStaffAccountSchema,
  grantRoleSchema,
  listAccountsQuerySchema,
  resetPasswordSchema,
  updateAccountSchema,
  type CreateStaffAccountDto,
  type GrantRoleDto,
  type ListAccountsQuery,
  type ResetPasswordDto,
  type UpdateAccountDto,
} from './accounts.schemas';
import { AccountsService } from './accounts.service';

const roleProperty = { type: 'string', enum: ['staff', 'branch_manager'], description: 'branch_manager: chỉ chủ chuỗi' };
const passwordProperty = { type: 'string', minLength: 8, maxLength: 128 };

@ApiTags('accounts')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
@Controller()
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get('accounts')
  @RequireRole(MANAGER_ROLES)
  @ApiOperation({
    summary: 'Danh sách tài khoản nhân viên, hoặc tìm tài khoản theo tên/SĐT/email/mã (`q`)',
    description: 'Quản lý chi nhánh chỉ thấy vai trò tại chi nhánh mình (RLS). Gồm cả tài khoản đã khóa (`lockedAt`).',
  })
  list(@Query({ schema: listAccountsQuerySchema }) query: ListAccountsQuery) {
    return this.accounts.list(query);
  }

  @Post('branches/:branchId/staff-accounts')
  @RequireRole(MANAGER_ROLES, { branchParam: 'branchId' })
  @ApiOperation({ summary: 'Tạo tài khoản nhân viên tại chi nhánh (quản lý chi nhánh đó, hoặc chủ chuỗi)' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['fullName', 'password'],
      properties: {
        fullName: { type: 'string', example: 'Trần Thị B' },
        phone: { type: 'string', example: '0907654321' },
        email: { type: 'string', example: 'b@basement.local' },
        password: passwordProperty,
        role: { ...roleProperty, default: 'staff' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Đã tạo' })
  @ApiResponse({ status: 409, description: 'Số điện thoại hoặc email đã có tài khoản' })
  createStaff(
    @CurrentUser() user: AuthUser,
    @Param('branchId', { schema: uuidSchema }) branchId: string,
    @Body({ schema: createStaffAccountSchema }) body: CreateStaffAccountDto,
  ) {
    return this.accounts.createStaff(user, branchId, body);
  }

  @Post('branches/:branchId/roles')
  @RequireRole(MANAGER_ROLES, { branchParam: 'branchId' })
  @ApiOperation({ summary: 'Cấp vai trò tại chi nhánh cho tài khoản đã có' })
  @ApiBody({
    schema: { type: 'object', required: ['userId', 'role'], properties: { userId: { type: 'string' }, role: roleProperty } },
  })
  @ApiResponse({ status: 201, description: 'Đã cấp' })
  @ApiResponse({ status: 409, description: 'Đã có vai trò này tại chi nhánh' })
  grantRole(
    @CurrentUser() user: AuthUser,
    @Param('branchId', { schema: uuidSchema }) branchId: string,
    @Body({ schema: grantRoleSchema }) body: GrantRoleDto,
  ) {
    return this.accounts.grantRole(user, branchId, body);
  }

  @Post('user-roles/:id/revoke')
  @RequireRole(MANAGER_ROLES, { recordBranch: 'vai trò' })
  @HttpCode(200)
  @ApiOperation({ summary: 'Thu hồi vai trò (quản lý: chỉ vai trò nhân viên tại chi nhánh mình)' })
  @ApiResponse({ status: 404, description: 'Không có vai trò, hoặc vai trò ở chi nhánh không được xem' })
  revokeRole(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidSchema }) id: string) {
    return this.accounts.revokeRole(user, id);
  }

  @Patch('accounts/:id')
  @RequireRole(OWNER_ROLES)
  @ApiOperation({ summary: 'Sửa họ tên, SĐT, email (chủ chuỗi)' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        fullName: { type: 'string' },
        phone: { type: 'string', nullable: true },
        email: { type: 'string', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 409, description: 'Số điện thoại hoặc email đã có tài khoản' })
  update(@Param('id', { schema: uuidSchema }) id: string, @Body({ schema: updateAccountSchema }) body: UpdateAccountDto) {
    return this.accounts.update(id, body);
  }

  @Post('accounts/:id/lock')
  @RequireRole(OWNER_ROLES)
  @HttpCode(200)
  @ApiOperation({ summary: 'Khóa tài khoản (chủ chuỗi): đăng nhập và token hiện có bị từ chối ngay' })
  @ApiResponse({ status: 409, description: 'Tự khóa mình, hoặc người này đang có phiên ngồi mở' })
  lock(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidSchema }) id: string) {
    return this.accounts.lock(user, id);
  }

  @Post('accounts/:id/unlock')
  @RequireRole(OWNER_ROLES)
  @HttpCode(200)
  @ApiOperation({ summary: 'Mở khóa tài khoản (chủ chuỗi)' })
  @ApiResponse({ status: 409, description: 'SĐT/email/mã thành viên đã được tài khoản khác dùng' })
  unlock(@Param('id', { schema: uuidSchema }) id: string) {
    return this.accounts.unlock(id);
  }

  @Post('accounts/:id/reset-password')
  @RequireRole(OWNER_ROLES)
  @HttpCode(204)
  @ApiOperation({
    summary: 'Đặt lại mật khẩu cho người khác (chủ chuỗi)',
    description: 'Giao diện gợi ý chuỗi ngẫu nhiên và hiện một lần. Token đang có của người đó vẫn dùng được đến khi hết hạn.',
  })
  @ApiBody({ schema: { type: 'object', required: ['password'], properties: { password: passwordProperty } } })
  @ApiResponse({ status: 204, description: 'Đã đặt lại' })
  async resetPassword(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: resetPasswordSchema }) body: ResetPasswordDto,
  ) {
    await this.accounts.resetPassword(user, id, body);
  }
}
