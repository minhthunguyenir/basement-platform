import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { STAFF_ROLES } from '../authorization/roles';
import { idSchema } from '../seat-sessions/seat-sessions.schemas';
import {
  membershipQuoteSchema,
  sellMembershipSchema,
  type MembershipQuoteDto,
  type SellMembershipDto,
} from './memberships.schemas';
import { MembershipsService } from './memberships.service';

@ApiTags('memberships')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
@Controller()
export class MembershipsController {
  constructor(private readonly memberships: MembershipsService) {}

  @Get('membership-plans')
  @Can.Anyone()
  @ApiOperation({ summary: 'Danh mục gói tháng đang bán' })
  listPlans() {
    return this.memberships.listPlans();
  }

  @Get('memberships/me')
  @Can.Anyone()
  @ApiOperation({ summary: 'Gói tháng của tôi (mới nhất trước)' })
  listMine(@CurrentUser() user: AuthUser) {
    return this.memberships.listForCustomer(user.id);
  }

  @Get('customers/:customerId/memberships')
  @RequireRole(STAFF_ROLES)
  @ApiOperation({ summary: 'Gói tháng của một khách (nhân viên xem tại quầy; gói dùng ở mọi chi nhánh)' })
  listForCustomer(@Param('customerId', { schema: idSchema }) customerId: string) {
    return this.memberships.listForCustomer(customerId);
  }

  @Post('branches/:branchId/memberships/vietqr')
  @RequireRole(STAFF_ROLES, { branchParam: 'branchId' })
  @HttpCode(200)
  @ApiOperation({
    summary: 'Mã VietQR để khách chuyển khoản trước khi bán gói',
    description:
      'Kiểm tra như khi bán, cấp sẵn mã hóa đơn và trả mã VietQR (nội dung chuyển khoản = mã hóa đơn bỏ dấu ' +
      'gạch). Chưa ghi gì vào DB. Nhận tiền xong thì gọi POST /branches/:branchId/memberships với ' +
      '`method: "bank_transfer"` và `invoiceCode` này.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['customerId', 'planId'],
      properties: { customerId: { type: 'string', format: 'uuid' }, planId: { type: 'string', format: 'uuid' } },
    },
  })
  @ApiResponse({ status: 200, description: '`{ invoiceCode, vietqr }`' })
  @ApiResponse({ status: 409, description: 'Khách vãng lai, khách còn gói chưa hết hạn, hoặc gói 0 ₫' })
  quoteVietQr(
    @CurrentUser() user: AuthUser,
    @Param('branchId', { schema: idSchema }) branchId: string,
    @Body({ schema: membershipQuoteSchema }) body: MembershipQuoteDto,
  ) {
    return this.memberships.quoteVietQr(user, branchId, body);
  }

  @Post('branches/:branchId/memberships')
  @RequireRole(STAFF_ROLES, { branchParam: 'branchId' })
  @ApiOperation({
    summary: 'Bán gói tháng tại quầy (đã thu tiền)',
    description:
      'Một bước: tạo gói `active` bắt đầu hôm nay (giờ Việt Nam), hóa đơn đã thu và lần thu tiền đã xác nhận. ' +
      'Khách vãng lai hoặc khách còn gói chưa hết hạn: 409.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['customerId', 'planId', 'method'],
      properties: {
        customerId: { type: 'string', format: 'uuid' },
        planId: { type: 'string', format: 'uuid' },
        method: { type: 'string', enum: ['cash', 'bank_transfer'] },
        invoiceCode: { type: 'string', example: 'HD-261212-ABC234', description: 'Mã đã cấp khi tạo mã VietQR' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Đã bán: trả `{ membership, invoice }`' })
  @ApiResponse({ status: 404, description: 'Không có chi nhánh, khách hoặc gói' })
  @ApiResponse({ status: 409, description: 'Khách vãng lai, hoặc khách đang có gói' })
  sell(
    @CurrentUser() user: AuthUser,
    @Param('branchId', { schema: idSchema }) branchId: string,
    @Body({ schema: sellMembershipSchema }) body: SellMembershipDto,
  ) {
    return this.memberships.sell(user, branchId, body);
  }
}
