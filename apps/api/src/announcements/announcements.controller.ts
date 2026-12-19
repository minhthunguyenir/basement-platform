import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { MANAGER_ROLES } from '../authorization/roles';
import { uuidSchema } from '../common/uuid-schema';
import {
  BODY_MAX,
  TITLE_MAX,
  createAnnouncementSchema,
  feedQuerySchema,
  manageQuerySchema,
  updateAnnouncementSchema,
  type CreateAnnouncementDto,
  type FeedQuery,
  type ManageQuery,
  type UpdateAnnouncementDto,
} from './announcements.schemas';
import { AnnouncementsService } from './announcements.service';

const editableProperties = {
  title: { type: 'string', maxLength: TITLE_MAX, example: 'Nghỉ Tết Dương lịch' },
  body: {
    type: 'string',
    maxLength: BODY_MAX,
    description: 'Văn bản thuần; giữ xuống dòng, URL http(s) hiện thành liên kết',
    example: 'Basement nghỉ ngày 01/01/2027.\nChi tiết: https://example.com',
  },
  audience: { type: 'string', enum: ['customers', 'staff', 'all'] },
  publishAt: {
    type: 'string',
    format: 'date-time',
    description: 'Bỏ trống = đăng ngay; thời điểm sau này = lên lịch',
    example: '2026-12-30T08:00:00+07:00',
  },
  expiresAt: {
    type: 'string',
    format: 'date-time',
    nullable: true,
    description: 'null = không hết hạn; phải sau publishAt',
    example: '2027-01-02T00:00:00+07:00',
  },
  isPinned: { type: 'boolean', description: 'Ghim lên đầu bảng tin' },
};

@ApiTags('announcements')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  // -------------------------------------------------------------------- Người đọc

  @Get()
  @Can.Anyone()
  @ApiOperation({
    summary: 'Bảng tin thông báo của tôi (ghim trước, mới đăng trước)',
    description:
      'Chỉ bài đã tới giờ đăng, chưa hết hạn, chưa xóa, đúng đối tượng. Nhân viên: bài nhân viên/tất cả của ' +
      'toàn chuỗi và chi nhánh mình. Khách: bài khách/tất cả của mọi chi nhánh (mỗi bài có `branch`, null = toàn ' +
      'chuỗi). `branchId` chỉ lọc giao diện: bài của chi nhánh đó + bài toàn chuỗi. `unreadCount` tính trên mọi ' +
      'bài đang thấy, không theo bộ lọc.',
  })
  @ApiQuery({ name: 'branchId', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number, description: 'Mặc định 20, tối đa 50' })
  @ApiResponse({ status: 200, description: '`{ items, total, page, pageSize, unreadCount }`' })
  feed(@CurrentUser() user: AuthUser, @Query({ schema: feedQuerySchema }) query: FeedQuery) {
    return this.announcements.feed(user, query);
  }

  @Post('read-all')
  @Can.Anyone()
  @HttpCode(200)
  @ApiOperation({ summary: 'Đánh dấu đã đọc mọi thông báo đang thấy' })
  @ApiResponse({ status: 200, description: '`{ marked }`: số bài vừa đánh dấu' })
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.announcements.markAllRead(user);
  }

  @Post(':id/read')
  @Can.Anyone()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Đánh dấu đã đọc một thông báo',
    description: 'Gọi lại nhiều lần không lỗi. Không có thao tác "đánh dấu chưa đọc" (bảng chỉ ghi thêm).',
  })
  @ApiResponse({ status: 204, description: 'Đã đánh dấu' })
  @ApiResponse({ status: 404, description: 'Bài không có trên bảng tin của tôi (sai đối tượng, chưa đăng, hết hạn, đã xóa)' })
  async markRead(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidSchema }) id: string) {
    await this.announcements.markRead(user, id);
  }

  // -------------------------------------------------------------------- Người soạn

  @Get('manage')
  @RequireRole(MANAGER_ROLES)
  @ApiOperation({
    summary: 'Danh sách thông báo để quản lý, theo trạng thái',
    description:
      'Chủ chuỗi/quản lý toàn chuỗi: mọi bài. Quản lý chi nhánh: bài của chi nhánh mình (không gồm bài toàn ' +
      'chuỗi). `status`: active (đang hiển thị, mặc định), scheduled (đã lên lịch), expired (hết hạn), deleted.',
  })
  @ApiQuery({ name: 'status', required: false, enum: ['active', 'scheduled', 'expired', 'deleted'] })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number, description: 'Mặc định 20, tối đa 50' })
  @ApiResponse({ status: 200, description: '`{ items, total, page, pageSize }`, mỗi bài có `status`, `readCount`' })
  listManaged(@CurrentUser() user: AuthUser, @Query({ schema: manageQuerySchema }) query: ManageQuery) {
    return this.announcements.listManaged(user, query);
  }

  @Post()
  @RequireRole(MANAGER_ROLES)
  @ApiOperation({
    summary: 'Soạn thông báo',
    description:
      '`branchId`: id chi nhánh (quản lý chi nhánh đó) hoặc null = toàn chuỗi (chỉ chủ chuỗi/quản lý toàn chuỗi). ' +
      'Phạm vi không đổi được sau khi tạo.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['title', 'body', 'audience', 'branchId'],
      properties: { ...editableProperties, branchId: { type: 'string', format: 'uuid', nullable: true } },
    },
  })
  @ApiResponse({ status: 201, description: 'Đã tạo thông báo' })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ, hoặc hết hạn không sau thời điểm đăng' })
  @ApiResponse({ status: 404, description: 'Không có chi nhánh' })
  create(@CurrentUser() user: AuthUser, @Body({ schema: createAnnouncementSchema }) body: CreateAnnouncementDto) {
    return this.announcements.create(user, body);
  }

  @Patch(':id')
  @RequireRole(MANAGER_ROLES, { recordBranch: 'thông báo' })
  @ApiOperation({ summary: 'Sửa thông báo (nội dung, đối tượng, lịch đăng, hết hạn, ghim)' })
  @ApiBody({ schema: { type: 'object', properties: editableProperties } })
  @ApiResponse({ status: 200, description: 'Đã cập nhật' })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ, hoặc hết hạn không sau thời điểm đăng' })
  @ApiResponse({ status: 404, description: 'Không có thông báo, hoặc thông báo đã bị xóa' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: updateAnnouncementSchema }) body: UpdateAnnouncementDto,
  ) {
    return this.announcements.update(user, id, body);
  }

  @Delete(':id')
  @RequireRole(MANAGER_ROLES, { recordBranch: 'thông báo' })
  @HttpCode(204)
  @ApiOperation({ summary: 'Xóa mềm thông báo', description: 'Người đọc không còn thấy. Không khôi phục được.' })
  @ApiResponse({ status: 204, description: 'Đã xóa' })
  @ApiResponse({ status: 404, description: 'Không có thông báo, hoặc thông báo đã bị xóa' })
  async remove(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidSchema }) id: string) {
    await this.announcements.remove(user, id);
  }

  @Get(':id/reads')
  @RequireRole(MANAGER_ROLES, { recordBranch: 'thông báo' })
  @ApiOperation({ summary: 'Danh sách người đã đọc (mới nhất trước)' })
  @ApiResponse({ status: 200, description: 'Mảng `{ userId, fullName, memberCode, readAt }`' })
  @ApiResponse({ status: 404, description: 'Không có thông báo' })
  readers(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidSchema }) id: string) {
    return this.announcements.readers(user, id);
  }
}
