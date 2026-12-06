import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { MANAGER_ROLES, OWNER_ROLES } from '../authorization/roles';
import { uuidSchema } from '../common/uuid-schema';
import { createBranchSchema, updateBranchSchema, type CreateBranchDto, type UpdateBranchDto } from './branches.schemas';
import { BranchesService } from './branches.service';

const branchProperties = {
  name: { type: 'string', example: 'Basement TP.HCM' },
  address: { type: 'string', nullable: true, example: '12 Nguyễn Huệ, Q.1' },
  capacity: { type: 'integer', minimum: 1, example: 40 },
  openingHours: {
    type: 'object',
    nullable: true,
    description: 'Mở 24/24: { "open": "00:00", "close": "24:00" }',
    properties: { open: { type: 'string', example: '07:00' }, close: { type: 'string', example: '23:00' } },
  },
  lateFeePerDay: { type: 'integer', minimum: 0, example: 5000, description: 'VND' },
  defaultDepositAmount: { type: 'integer', minimum: 0, example: 100000, description: 'VND' },
};

@ApiTags('branches')
@Controller('branches')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Danh sách chi nhánh đang hoạt động (công khai)' })
  list() {
    return this.branches.listActive();
  }

  // Khai báo trước ':branchId' để 'locked' không bị hiểu là id.
  @Get('locked')
  @RequireRole(OWNER_ROLES)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Danh sách chi nhánh đã khóa (chủ chuỗi)' })
  listLocked() {
    return this.branches.listLocked();
  }

  @Get(':branchId')
  @Public()
  @ApiOperation({ summary: 'Chi tiết chi nhánh đang hoạt động (công khai)' })
  @ApiResponse({ status: 404, description: 'Không có chi nhánh, hoặc chi nhánh đã khóa' })
  get(@Param('branchId', { schema: uuidSchema }) branchId: string) {
    return this.branches.get(branchId);
  }

  @Post()
  @RequireRole(OWNER_ROLES)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Thêm chi nhánh (chủ chuỗi). Mã chi nhánh không đổi được sau khi tạo.' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['code', 'name', 'capacity'],
      properties: { code: { type: 'string', example: 'HUE' }, ...branchProperties },
    },
  })
  @ApiResponse({ status: 201, description: 'Đã thêm' })
  @ApiResponse({ status: 409, description: 'Mã chi nhánh đã được dùng' })
  create(@CurrentUser() user: AuthUser, @Body({ schema: createBranchSchema }) body: CreateBranchDto) {
    return this.branches.create(user, body);
  }

  @Patch(':branchId')
  @RequireRole(MANAGER_ROLES, { branchParam: 'branchId' })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sửa chi nhánh (chủ chuỗi, hoặc quản lý của chi nhánh đó)' })
  @ApiBody({ schema: { type: 'object', properties: branchProperties } })
  @ApiResponse({ status: 404, description: 'Không có chi nhánh, hoặc chi nhánh đã khóa' })
  @ApiResponse({ status: 409, description: 'Sức chứa nhỏ hơn số khách đang ngồi' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('branchId', { schema: uuidSchema }) branchId: string,
    @Body({ schema: updateBranchSchema }) body: UpdateBranchDto,
  ) {
    return this.branches.update(user, branchId, body);
  }

  @Post(':branchId/lock')
  @RequireRole(OWNER_ROLES)
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Khóa chi nhánh (chủ chuỗi): ẩn khỏi danh sách, không check-in được' })
  @ApiResponse({ status: 409, description: 'Còn khách đang ngồi' })
  lock(@CurrentUser() user: AuthUser, @Param('branchId', { schema: uuidSchema }) branchId: string) {
    return this.branches.lock(user, branchId);
  }

  @Post(':branchId/unlock')
  @RequireRole(OWNER_ROLES)
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mở lại chi nhánh đã khóa (chủ chuỗi)' })
  @ApiResponse({ status: 409, description: 'Mã chi nhánh đã được chi nhánh khác dùng' })
  unlock(@CurrentUser() user: AuthUser, @Param('branchId', { schema: uuidSchema }) branchId: string) {
    return this.branches.unlock(user, branchId);
  }
}
