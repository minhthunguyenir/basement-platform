import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { MANAGER_ROLES } from '../authorization/roles';
import { idSchema } from '../seat-sessions/seat-sessions.schemas';
import { updatePricesSchema, type UpdatePricesDto } from './price-table.schemas';
import { PriceTableService } from './price-table.service';

@ApiTags('pricing')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
@Controller('branches/:branchId')
export class PriceTableController {
  constructor(private readonly priceTable: PriceTableService) {}

  @Get('price-table')
  @Can.Anyone()
  @ApiOperation({
    summary: 'Bảng giá của chi nhánh: khung giờ theo ngày (1 = thứ Hai … 7 = Chủ nhật) kèm đơn giá/giờ',
  })
  @ApiResponse({ status: 404, description: 'Không có chi nhánh' })
  getTable(@Param('branchId', { schema: idSchema }) branchId: string) {
    return this.priceTable.getTable(branchId);
  }

  @Put('price-rules')
  @RequireRole(MANAGER_ROLES, { branchParam: 'branchId' })
  @ApiOperation({
    summary: 'Sửa đơn giá (quản lý chi nhánh, chủ chuỗi)',
    description:
      'Đặt đơn giá/giờ (VND) cho từng cặp khung giờ × hình thức ngồi; chưa có thì tạo. Có hiệu lực ngay cho mọi ' +
      'lần check-out sau đó, kể cả phiên đã vào từ trước; hóa đơn đã lập giữ giá cũ. Trả bảng giá mới.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['prices'],
      properties: {
        prices: {
          type: 'array',
          items: {
            type: 'object',
            required: ['timeSlotId', 'seatingType', 'pricePerHour'],
            properties: {
              timeSlotId: { type: 'string', format: 'uuid' },
              seatingType: { type: 'string', enum: ['laptop', 'no_laptop'] },
              pricePerHour: { type: 'integer', example: 7000 },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Khung giờ không thuộc chi nhánh' })
  updatePrices(
    @CurrentUser() user: AuthUser,
    @Param('branchId', { schema: idSchema }) branchId: string,
    @Body({ schema: updatePricesSchema }) body: UpdatePricesDto,
  ) {
    return this.priceTable.updatePrices(user, branchId, body);
  }
}
