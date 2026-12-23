import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { MANAGER_ROLES, STAFF_ROLES } from '../authorization/roles';
import { uuidSchema } from '../common/uuid-schema';
import {
  BODY_MAX,
  TITLE_MAX,
  createIdeaSchema,
  listIdeasQuerySchema,
  updateIdeaSchema,
  updateIdeaStatusSchema,
  type CreateIdeaDto,
  type ListIdeasQuery,
  type UpdateIdeaDto,
  type UpdateIdeaStatusDto,
} from './ideas.schemas';
import { IdeasService } from './ideas.service';

@ApiTags('ideas')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
@Controller('ideas')
export class IdeasController {
  constructor(private readonly ideas: IdeasService) {}

  @Get()
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Danh sách bài ý tưởng nhân viên',
    description:
      'Chỉ nhân viên trở lên. RLS tự giới hạn bài theo vai trò và chi nhánh: nhân viên thấy bài toàn chuỗi + chi nhánh ' +
      'mình (bài pending chỉ tác giả và người duyệt thấy); bài đã xóa mềm chỉ người duyệt phạm vi đó thấy khi `includeDeleted=true`.',
  })
  @ApiQuery({ name: 'status', required: false, enum: ['pending', 'reviewing', 'resolved', 'rejected'] })
  @ApiQuery({
    name: 'branchId',
    required: false,
    type: String,
    description: 'UUID chi nhánh, hoặc `chain` / `null` để lọc bài toàn chuỗi',
  })
  @ApiQuery({ name: 'includeDeleted', required: false, type: Boolean, description: 'Mặc định false' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number, description: 'Mặc định 20, tối đa 50' })
  @ApiResponse({ status: 200, description: '`{ items, total, page, pageSize }`' })
  list(@CurrentUser() user: AuthUser, @Query({ schema: listIdeasQuerySchema }) query: ListIdeasQuery) {
    return this.ideas.list(user, query);
  }

  @Get(':id')
  @RequireRole(STAFF_ROLES)
  @ApiOperation({ summary: 'Chi tiết một bài ý tưởng' })
  @ApiResponse({ status: 200, description: 'Chi tiết bài ý tưởng' })
  @ApiResponse({ status: 400, description: 'ID không phải UUID hợp lệ' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy bài ý tưởng hoặc không có quyền xem' })
  findOne(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidSchema }) id: string) {
    return this.ideas.findOne(user, id);
  }

  @Post()
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Tạo bài ý tưởng mới',
    description: 'Chỉ nhân viên trở lên. `branchId` bỏ trống hoặc `null` = toàn chuỗi. Luôn khởi tạo ở trạng thái `pending`.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['title', 'body'],
      properties: {
        title: { type: 'string', maxLength: TITLE_MAX, example: 'Thêm ổ cắm ở dãy bàn cạnh cửa sổ' },
        body: { type: 'string', maxLength: BODY_MAX, example: 'Khách mang laptop hay hỏi chỗ cắm sạc ở khu này.' },
        branchId: { type: 'string', format: 'uuid', nullable: true, description: 'null hoặc bỏ trống = toàn chuỗi' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Đã tạo bài ý tưởng' })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy chi nhánh' })
  create(@CurrentUser() user: AuthUser, @Body({ schema: createIdeaSchema }) body: CreateIdeaDto) {
    return this.ideas.create(user, body);
  }

  @Patch(':id')
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Tác giả sửa tiêu đề / nội dung bài ý tưởng',
    description: 'Chỉ tác giả sửa được bài của mình khi bài còn trạng thái `pending` và chưa bị xóa.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string', maxLength: TITLE_MAX },
        body: { type: 'string', maxLength: BODY_MAX },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Đã cập nhật bài ý tưởng' })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ' })
  @ApiResponse({ status: 403, description: 'Không phải tác giả bài ý tưởng' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy bài ý tưởng' })
  @ApiResponse({ status: 409, description: 'Bài không còn ở trạng thái pending hoặc đã bị xóa' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: updateIdeaSchema }) body: UpdateIdeaDto,
  ) {
    return this.ideas.update(user, id, body);
  }

  @Patch(':id/status')
  @RequireRole(MANAGER_ROLES, { recordBranch: 'bài ý tưởng' })
  @ApiOperation({
    summary: 'Người duyệt đổi trạng thái bài ý tưởng',
    description:
      'Chuyển sang `pending | reviewing | resolved | rejected`. Khi `resolved` tự gán `resolvedBy`/`resolvedAt`; ' +
      'các trạng thái khác tự đặt về `null` theo CHECK constraint.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['status'],
      properties: {
        status: { type: 'string', enum: ['pending', 'reviewing', 'resolved', 'rejected'] },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Đã cập nhật trạng thái' })
  @ApiResponse({ status: 400, description: 'Trạng thái hoặc ID không hợp lệ' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy bài ý tưởng' })
  @ApiResponse({ status: 409, description: 'Bài ý tưởng đã bị xóa' })
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: updateIdeaStatusSchema }) body: UpdateIdeaStatusDto,
  ) {
    return this.ideas.updateStatus(user, id, body);
  }

  @Delete(':id')
  @RequireRole(MANAGER_ROLES, { recordBranch: 'bài ý tưởng' })
  @HttpCode(204)
  @ApiOperation({
    summary: 'Người duyệt xóa mềm bài ý tưởng',
    description: 'Gán `deleted_at` và `deleted_by`. Gọi lại trên bài đã xóa mềm là idempotent (204).',
  })
  @ApiResponse({ status: 204, description: 'Đã xóa mềm' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy bài ý tưởng' })
  async remove(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidSchema }) id: string) {
    await this.ideas.remove(user, id);
  }
}
