import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { STAFF_ROLES } from '../authorization/roles';
import { uuidSchema } from '../common/uuid-schema';
import {
  customerHistoryQuerySchema,
  customerInvoicesQuerySchema,
  customerLookupQuerySchema,
  listCustomersQuerySchema,
  registerCustomerSchema,
  updateCustomerSchema,
  type CustomerHistoryQuery,
  type CustomerInvoicesQuery,
  type CustomerLookupQuery,
  type ListCustomersQuery,
  type RegisterCustomerDto,
  type UpdateCustomerDto,
} from './accounts.schemas';
import { CustomerDirectoryService } from './customer-directory.service';
import { CustomersService } from './customers.service';

@ApiTags('customers')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
@Controller('customers')
export class CustomersController {
  constructor(
    private readonly customers: CustomersService,
    private readonly directory: CustomerDirectoryService,
  ) {}

  @Get()
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Danh sách khách hàng: khách vãng lai và tài khoản khách (không gồm tài khoản chỉ là nhân viên)',
    description:
      'Khách thuộc cấp tổ chức nên mọi nhân viên thấy cùng một danh sách. `lastVisitAt` chỉ tính phiên ở chi nhánh ' +
      'người gọi được xem (RLS). Sắp xếp mới tạo trước.',
  })
  list(@Query({ schema: listCustomersQuerySchema }) query: ListCustomersQuery) {
    return this.directory.list(query);
  }

  @Get('lookup')
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Tìm khách tại quầy theo số điện thoại hoặc mã thành viên (khớp chính xác)',
    description: 'Trả `{ customer: null }` khi không thấy. Không gồm tài khoản đã khóa.',
  })
  async lookup(@Query({ schema: customerLookupQuerySchema }) query: CustomerLookupQuery) {
    return { customer: await this.customers.lookup(query) };
  }

  @Get(':id')
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Chi tiết một khách, kể cả đã khóa',
    description: '`activeSession`: phiên đang mở ở bất kỳ chi nhánh nào (chỉ lộ chi nhánh và giờ vào).',
  })
  @ApiResponse({ status: 404, description: 'Không có khách này (hoặc là tài khoản chỉ là nhân viên)' })
  findOne(@Param('id', { schema: uuidSchema }) id: string) {
    return this.directory.findOne(id);
  }

  @Get(':id/seat-sessions')
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Lịch sử phiên ngồi của khách, mới nhất trước',
    description: 'Chỉ gồm chi nhánh người gọi được xem (RLS); chủ chuỗi thấy mọi chi nhánh. Lọc thêm bằng `branchId`.',
  })
  @ApiResponse({ status: 404, description: 'Không có khách này' })
  sessions(
    @Param('id', { schema: uuidSchema }) id: string,
    @Query({ schema: customerHistoryQuerySchema }) query: CustomerHistoryQuery,
  ) {
    return this.directory.sessions(id, query);
  }

  @Get(':id/invoices')
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Hóa đơn của khách (phiên ngồi, gói tháng, canteen), mới nhất trước',
    description: 'Chỉ gồm chi nhánh người gọi được xem (RLS). Xem đủ chi tiết và thu tiền qua `/invoices/:id`.',
  })
  @ApiResponse({ status: 404, description: 'Không có khách này' })
  invoices(
    @Param('id', { schema: uuidSchema }) id: string,
    @Query({ schema: customerInvoicesQuerySchema }) query: CustomerInvoicesQuery,
  ) {
    return this.directory.invoices(id, query);
  }

  @Patch(':id')
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Sửa họ tên, SĐT, email của khách',
    description:
      'Khách vãng lai: mọi nhân viên. Tài khoản khách: chỉ chủ chuỗi (vai trò khác nhận 403). ' +
      'Khóa, mở khóa, đặt lại mật khẩu: dùng `/accounts/:id/...` (chủ chuỗi).',
  })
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
  @ApiResponse({ status: 403, description: 'Sửa tài khoản khách mà không phải chủ chuỗi' })
  @ApiResponse({ status: 404, description: 'Không có khách này, hoặc tài khoản đã khóa' })
  @ApiResponse({ status: 409, description: 'Số điện thoại hoặc email đã thuộc người khác' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: updateCustomerSchema }) body: UpdateCustomerDto,
  ) {
    return this.directory.update(user, id, body);
  }

  @Post()
  // BẮT BUỘC: app.register_customer() là SECURITY DEFINER và không tự kiểm tra vai trò.
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Nhân viên tạo tài khoản khách (không có đăng ký công khai)',
    description:
      'Số điện thoại trùng khách vãng lai thì nâng khách đó thành tài khoản (giữ id, lịch sử, mã thành viên); ' +
      '`upgraded` = true. Mật khẩu ban đầu do nhân viên nhập (giao diện gợi ý chuỗi ngẫu nhiên).',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['fullName', 'phone', 'password'],
      properties: {
        fullName: { type: 'string', example: 'Nguyễn Văn A' },
        phone: { type: 'string', example: '0901234567' },
        email: { type: 'string', example: 'a@example.com' },
        password: { type: 'string', minLength: 8, maxLength: 128 },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Đã tạo hoặc nâng cấp' })
  @ApiResponse({ status: 409, description: 'Số điện thoại hoặc email đã thuộc một tài khoản' })
  register(@CurrentUser() user: AuthUser, @Body({ schema: registerCustomerSchema }) body: RegisterCustomerDto) {
    return this.customers.register(user, body);
  }
}
