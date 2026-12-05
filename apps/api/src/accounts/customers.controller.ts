import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { STAFF_ROLES } from '../authorization/roles';
import {
  customerLookupQuerySchema,
  registerCustomerSchema,
  type CustomerLookupQuery,
  type RegisterCustomerDto,
} from './accounts.schemas';
import { CustomersService } from './customers.service';

@ApiTags('customers')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get('lookup')
  @RequireRole(STAFF_ROLES)
  @ApiOperation({
    summary: 'Tìm khách tại quầy theo số điện thoại hoặc mã thành viên (khớp chính xác)',
    description: 'Trả `{ customer: null }` khi không thấy. Không gồm tài khoản đã khóa.',
  })
  async lookup(@Query({ schema: customerLookupQuerySchema }) query: CustomerLookupQuery) {
    return { customer: await this.customers.lookup(query) };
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
