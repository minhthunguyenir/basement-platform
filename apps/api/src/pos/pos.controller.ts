import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { MANAGER_ROLES, STAFF_ROLES } from '../authorization/roles';
import { uuidSchema } from '../common/uuid-schema';
import {
  cancelOrderSchema,
  createOrderSchema,
  createProductSchema,
  listOrdersQuerySchema,
  listProductsQuerySchema,
  lookupPosCustomerQuerySchema,
  payOrderSchema,
  updateProductSchema,
  vietqrWebhookSchema,
  type CancelOrderDto,
  type CreateOrderDto,
  type CreateProductDto,
  type ListOrdersQuery,
  type ListProductsQuery,
  type LookupPosCustomerQuery,
  type PayOrderDto,
  type UpdateProductDto,
  type VietQrWebhookDto,
} from './pos.schemas';
import { PosService } from './pos.service';

@ApiTags('pos')
@Controller('pos')
export class PosController {
  constructor(private readonly pos: PosService) {}

  // =========================================================================
  // 1. Danh mục sản phẩm & trạng thái phục vụ chi nhánh
  // =========================================================================

  @Get('products')
  @RequireRole(STAFF_ROLES)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Danh sách sản phẩm POS kèm giá và trạng thái còn món tại chi nhánh',
    description: 'Lọc theo branchId, từ khóa tìm kiếm (search), danh mục (category: drink | food), trạng thái phục vụ (isAvailable).',
  })
  @ApiResponse({ status: 200, description: 'Danh sách sản phẩm' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  listProducts(@CurrentUser() user: AuthUser, @Query({ schema: listProductsQuerySchema }) query: ListProductsQuery) {
    return this.pos.listProducts(user, query);
  }

  @Post('products')
  @RequireRole(MANAGER_ROLES)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Tạo sản phẩm mới (có thể thiết lập giá & trạng thái phục vụ cho chi nhánh)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'category', 'defaultPrice'],
      properties: {
        name: { type: 'string', example: 'Matcha Latte' },
        category: { type: 'string', enum: ['drink', 'food'] },
        defaultPrice: { type: 'integer', example: 35000 },
        branchId: { type: 'string', format: 'uuid' },
        price: { type: 'integer', nullable: true, example: 38000 },
        isAvailable: { type: 'boolean', example: true },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Đã tạo sản phẩm' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 409, description: 'Trùng tên sản phẩm' })
  createProduct(@CurrentUser() user: AuthUser, @Body({ schema: createProductSchema }) body: CreateProductDto) {
    return this.pos.createProduct(user, body);
  }

  @Patch('products/:id')
  @RequireRole(MANAGER_ROLES, { recordBranch: 'sản phẩm chi nhánh' })
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cập nhật sản phẩm, giá bán và trạng thái Còn món / Tạm hết',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        category: { type: 'string', enum: ['drink', 'food'] },
        defaultPrice: { type: 'integer' },
        isAvailable: { type: 'boolean' },
        branchId: { type: 'string', format: 'uuid' },
        price: { type: 'integer', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Đã cập nhật sản phẩm' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy sản phẩm' })
  updateProduct(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: updateProductSchema }) body: UpdateProductDto,
  ) {
    return this.pos.updateProduct(user, id, body);
  }

  @Get('customers/lookup')
  @RequireRole(STAFF_ROLES)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Tra cứu khách hàng tại quầy bán hàng theo số điện thoại',
  })
  @ApiResponse({ status: 200, description: 'Thông tin khách hàng' })
  @ApiResponse({ status: 400, description: 'Số điện thoại không hợp lệ' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy khách hàng với số điện thoại này' })
  lookupCustomer(@Query({ schema: lookupPosCustomerQuerySchema }) query: LookupPosCustomerQuery) {
    return this.pos.lookupCustomerByPhone(query);
  }

  // =========================================================================
  // 2. Quản lý đơn hàng POS
  // =========================================================================

  @Get('orders')
  @RequireRole(STAFF_ROLES)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Danh sách đơn hàng POS theo chi nhánh (lọc trạng thái, ngày, phân trang)',
  })
  @ApiResponse({ status: 200, description: 'Danh sách đơn hàng phân trang' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  listOrders(@CurrentUser() user: AuthUser, @Query({ schema: listOrdersQuerySchema }) query: ListOrdersQuery) {
    return this.pos.listOrders(user, query);
  }

  @Get('orders/:id')
  @RequireRole(STAFF_ROLES, { recordBranch: 'đơn hàng' })
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Chi tiết đơn hàng POS gồm danh sách món, khách/phiên ngồi và lịch sử thanh toán',
  })
  @ApiResponse({ status: 200, description: 'Chi tiết đơn hàng' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy đơn hàng' })
  getOrder(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidSchema }) id: string) {
    return this.pos.getOrder(user, id);
  }

  @Post('orders')
  @RequireRole(STAFF_ROLES)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Tạo đơn hàng POS mới',
    description: 'Tính tổng tiền từ giá thực tế trong DB và kiểm tra trạng thái còn món tại chi nhánh trong transaction.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['branchId', 'items'],
      properties: {
        branchId: { type: 'string', format: 'uuid' },
        seatSessionId: { type: 'string', format: 'uuid' },
        customerId: { type: 'string', format: 'uuid' },
        items: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            required: ['productId', 'quantity'],
            properties: {
              productId: { type: 'string', format: 'uuid' },
              quantity: { type: 'integer', minimum: 1 },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Đã tạo đơn hàng' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 409, description: 'Hết hàng hoặc sản phẩm chưa mở bán' })
  createOrder(@CurrentUser() user: AuthUser, @Body({ schema: createOrderSchema }) body: CreateOrderDto) {
    return this.pos.createOrder(user, body);
  }

  @Post('orders/:id/cancel')
  @RequireRole(STAFF_ROLES, { recordBranch: 'đơn hàng' })
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Hủy đơn hàng chưa thanh toán' })
  @ApiBody({
    required: false,
    schema: {
      type: 'object',
      properties: {
        reason: { type: 'string', example: 'Khách đổi ý' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Đã hủy đơn hàng' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 409, description: 'Đơn đã thanh toán hoặc đã bị hủy' })
  cancelOrder(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: cancelOrderSchema }) body: CancelOrderDto,
  ) {
    return this.pos.cancelOrder(user, id, body);
  }

  // =========================================================================
  // 3. Thanh toán Tiền mặt & VietQR
  // =========================================================================

  @Post('orders/:id/pay')
  @RequireRole(STAFF_ROLES, { recordBranch: 'đơn hàng' })
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Thanh toán đơn hàng bằng tiền mặt (cash) hoặc tạo mã VietQR (vietqr)',
    description:
      '`cash`: chốt trạng thái paid ngay lập tức. `vietqr`: tạo bản ghi payment pending và trả về `qrUrl` cùng thông tin chuyển khoản.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['method'],
      properties: {
        method: { type: 'string', enum: ['cash', 'vietqr', 'bank_transfer'] },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Kết quả thanh toán / thông tin VietQR' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 409, description: 'Đơn đã thanh toán hoặc đã bị hủy' })
  payOrder(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: payOrderSchema }) body: PayOrderDto,
  ) {
    return this.pos.payOrder(user, id, body);
  }

  @Post('orders/:id/confirm-vietqr')
  @RequireRole(STAFF_ROLES, { recordBranch: 'đơn hàng' })
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Thu ngân xác nhận thủ công đã nhận đủ tiền chuyển khoản VietQR',
  })
  @ApiResponse({ status: 200, description: 'Đã xác nhận thanh toán VietQR' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 409, description: 'Đơn đã thanh toán hoặc đã bị hủy' })
  confirmVietQr(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidSchema }) id: string) {
    return this.pos.confirmVietQr(user, id);
  }

  @Public()
  @Post('webhooks/vietqr')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Webhook tự động đối soát biến động số dư VietQR từ bên thứ ba',
    description: 'Xác thực qua header `x-vietqr-secret` (hoặc `x-webhook-secret`) khớp với biến môi trường `VIETQR_WEBHOOK_SECRET`.',
  })
  @ApiHeader({
    name: 'x-vietqr-secret',
    required: true,
    description: 'Secret xác thực webhook (VIETQR_WEBHOOK_SECRET)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        transferContent: { type: 'string', example: 'HD261207ABCDEF' },
        amount: { type: 'number', example: 45000 },
        transactionId: { type: 'string', example: 'FT2634100001' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Kết quả đối soát webhook' })
  @ApiResponse({ status: 401, description: 'Sai hoặc thiếu webhook secret' })
  handleVietQrWebhook(
    @Headers('x-vietqr-secret') vietQrSecret: string | undefined,
    @Headers('x-webhook-secret') webhookSecret: string | undefined,
    @Body({ schema: vietqrWebhookSchema }) body: VietQrWebhookDto,
  ) {
    return this.pos.handleVietQrWebhook(vietQrSecret ?? webhookSecret, body);
  }
}
