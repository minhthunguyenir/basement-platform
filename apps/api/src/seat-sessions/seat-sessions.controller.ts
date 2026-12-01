import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { STAFF_ROLES } from '../authorization/roles';
import {
  activeSessionsQuerySchema,
  checkInSchema,
  idSchema,
  manualCloseSchema,
  voidSchema,
  type ActiveSessionsQuery,
  type CheckInDto,
  type ManualCloseDto,
  type VoidDto,
} from './seat-sessions.schemas';
import { SeatSessionsService } from './seat-sessions.service';

const reasonBody = {
  type: 'object',
  required: ['reason'],
  properties: { reason: { type: 'string', example: 'Khách quên check-out, camera ghi nhận rời lúc 21:30' } },
};

@ApiTags('seat-sessions')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
@Controller()
export class SeatSessionsController {
  constructor(private readonly sessions: SeatSessionsService) {}

  @Post('branches/:branchId/seat-sessions')
  @RequireRole(STAFF_ROLES, { branchParam: 'branchId' })
  @ApiOperation({
    summary: 'Check-in: mở phiên ngồi tại quầy',
    description:
      'Gửi `memberCode` (quét QR của khách) hoặc `guest` (khách vãng lai: số điện thoại và/hoặc họ tên). ' +
      'Khách vãng lai trùng số điện thoại được dùng lại; số thuộc tài khoản khách hàng thì báo 409.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['seatingType'],
      properties: {
        seatingType: { type: 'string', enum: ['laptop', 'no_laptop'] },
        memberCode: { type: 'string', example: 'BSM-0013' },
        guest: {
          type: 'object',
          properties: { phone: { type: 'string', example: '0900000099' }, fullName: { type: 'string' } },
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Đã mở phiên' })
  @ApiResponse({ status: 404, description: 'Không có chi nhánh hoặc mã thành viên' })
  @ApiResponse({ status: 409, description: 'Hết chỗ, khách đang có phiên mở, hoặc số điện thoại thuộc tài khoản' })
  checkIn(
    @CurrentUser() user: AuthUser,
    @Param('branchId', { schema: idSchema }) branchId: string,
    @Body({ schema: checkInSchema }) body: CheckInDto,
  ) {
    return this.sessions.checkIn(user, branchId, body);
  }

  @Get('branches/:branchId/seat-sessions/active')
  @RequireRole(STAFF_ROLES, { branchParam: 'branchId' })
  @ApiOperation({ summary: 'Các phiên đang mở ở chi nhánh (lọc theo memberCode khi quét QR lúc khách về)' })
  listActive(
    @Param('branchId', { schema: idSchema }) branchId: string,
    @Query({ schema: activeSessionsQuerySchema }) query: ActiveSessionsQuery,
  ) {
    return this.sessions.listActive(branchId, query);
  }

  @Post('seat-sessions/:id/check-out')
  @RequireRole(STAFF_ROLES, { recordBranch: 'phiên ngồi' })
  @HttpCode(200)
  @ApiOperation({ summary: 'Check-out: khách về, đóng phiên bình thường' })
  @ApiResponse({ status: 409, description: 'Phiên đã đóng hoặc đã hủy' })
  checkOut(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string) {
    return this.sessions.checkOut(user, id);
  }

  @Post('seat-sessions/:id/manual-close')
  @RequireRole(STAFF_ROLES, { recordBranch: 'phiên ngồi' })
  @HttpCode(200)
  @ApiOperation({
    summary: 'Đóng phiên khách quên check-out (bắt buộc lý do)',
    description: '`endedAt` là giờ rời ước tính (ISO 8601), bỏ trống = bây giờ; không sớm hơn giờ vào.',
  })
  @ApiBody({
    schema: {
      ...reasonBody,
      properties: { ...reasonBody.properties, endedAt: { type: 'string', format: 'date-time' } },
    },
  })
  @ApiResponse({ status: 409, description: 'Phiên đã đóng hoặc đã hủy' })
  manualClose(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: manualCloseSchema }) body: ManualCloseDto,
  ) {
    return this.sessions.manualClose(user, id, body);
  }

  @Post('seat-sessions/:id/void')
  @RequireRole(STAFF_ROLES, { recordBranch: 'phiên ngồi' })
  @HttpCode(200)
  // Nhân viên được hủy để sửa sai sót tại quầy ngay. Mỗi lần hủy ghi lý do và voided_by,
  // để báo cáo (phân hệ G) đối soát các phiên bị hủy theo nhân viên.
  @ApiOperation({ summary: 'Hủy phiên mở nhầm (bắt buộc lý do, không tính tiền)' })
  @ApiBody({ schema: { ...reasonBody, properties: { reason: { type: 'string', example: 'Mở nhầm khách' } } } })
  @ApiResponse({ status: 409, description: 'Phiên đã đóng hoặc đã hủy' })
  voidSession(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: voidSchema }) body: VoidDto,
  ) {
    return this.sessions.voidSession(user, id, body);
  }
}
