import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { STAFF_ROLES } from '../authorization/roles';
import { idSchema } from '../seat-sessions/seat-sessions.schemas';
import { confirmPaymentSchema, type ConfirmPaymentDto } from './invoices.schemas';
import { InvoicesService } from './invoices.service';

@ApiTags('invoices')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
@Controller()
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get('branches/:branchId/invoices/unpaid')
  @RequireRole(STAFF_ROLES, { branchParam: 'branchId' })
  @ApiOperation({ summary: 'Hóa đơn chưa thu tiền ở chi nhánh (cũ nhất trước)' })
  listUnpaid(@Param('branchId', { schema: idSchema }) branchId: string) {
    return this.invoices.listUnpaid(branchId);
  }

  @Get('invoices/:id')
  @RequireRole(STAFF_ROLES, { recordBranch: 'hóa đơn' })
  @ApiOperation({ summary: 'Chi tiết hóa đơn: các đoạn tính tiền của phiên ngồi và các lần thu tiền' })
  @ApiResponse({ status: 404, description: 'Không có hóa đơn (hoặc thuộc chi nhánh không được giao)' })
  get(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string) {
    return this.invoices.get(user, id);
  }

  @Post('invoices/:id/vietqr')
  @RequireRole(STAFF_ROLES, { recordBranch: 'hóa đơn' })
  @HttpCode(200)
  @ApiOperation({
    summary: 'Tạo (hoặc lấy lại) mã VietQR: tiền ngồi chưa thu + đơn canteen chưa trả của phiên',
    description:
      'Tạo một lần chuyển khoản `pending` giữ nội dung chuyển khoản (mã hóa đơn bỏ dấu gạch) và trả URL ảnh QR, ' +
      'tài khoản nhận, số tiền. Gọi lại thì trả đúng mã cũ. Nhân viên vẫn tự xác nhận bằng POST /invoices/:id/payments. ' +
      'Hóa đơn canteen thu ở Quầy bán hàng.',
  })
  @ApiResponse({ status: 200, description: 'Hóa đơn và thông tin mã VietQR' })
  @ApiResponse({ status: 400, description: 'Hóa đơn canteen' })
  @ApiResponse({ status: 409, description: 'Hóa đơn đã thanh toán, đã hủy hoặc 0 ₫' })
  createVietQr(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string) {
    return this.invoices.createVietQr(user, id);
  }

  @Post('invoices/:id/payments')
  @RequireRole(STAFF_ROLES, { recordBranch: 'hóa đơn' })
  @HttpCode(200)
  @ApiOperation({
    summary: 'Xác nhận đã thu đủ tiền (tiền mặt hoặc chuyển khoản)',
    description:
      'Nhân viên tự đối chiếu tiền mặt hoặc giao dịch chuyển khoản rồi bấm xác nhận. Hóa đơn chuyển `paid`. ' +
      'Chuyển khoản: xác nhận lần chuyển khoản đang chờ của mã VietQR (nếu đã tạo). Tiền mặt: hủy lần chuyển ' +
      'khoản đang chờ rồi ghi lần thu tiền mặt. Thu một lần ở check-out: gửi kèm `orderInvoiceIds` và ' +
      '`expectedTotal`; các hóa đơn canteen đó cũng chuyển `paid` và đơn chuyển `confirmed`. Danh sách hoặc tổng ' +
      'tiền khác dữ liệu hiện tại: 409. Gọi bằng id hóa đơn canteen: 400 (thu ở Quầy bán hàng).',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['method'],
      properties: {
        method: { type: 'string', enum: ['cash', 'bank_transfer'] },
        orderInvoiceIds: {
          type: 'array',
          items: { type: 'string', format: 'uuid' },
          description: 'Hóa đơn các đơn canteen chưa trả của phiên mà quầy đang hiện (thu một lần ở check-out)',
        },
        expectedTotal: { type: 'integer', example: 52000, description: 'Tổng tiền quầy đang hiện (VND)' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Đã thu tiền, trả hóa đơn' })
  @ApiResponse({ status: 409, description: 'Hóa đơn đã thanh toán/đã hủy, hoặc đơn canteen vừa thay đổi' })
  confirmPayment(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: confirmPaymentSchema }) body: ConfirmPaymentDto,
  ) {
    return this.invoices.confirmPayment(user, id, body);
  }
}
