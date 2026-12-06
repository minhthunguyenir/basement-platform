import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { RequireRole } from '../authorization/require-role.decorator';
import { MANAGER_ROLES } from '../authorization/roles';
import { idSchema } from '../seat-sessions/seat-sessions.schemas';
import { replacePriceTableSchema, type ReplacePriceTableDto } from './price-table.schemas';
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

  @Put('price-table')
  @RequireRole(MANAGER_ROLES, { branchParam: 'branchId' })
  @ApiOperation({
    summary: 'Thay cả bảng giá (quản lý chi nhánh, chủ chuỗi)',
    description:
      'Mỗi dòng là một khung giờ (HH:MM, giờ kết thúc tối đa 24:00) áp dụng cho các ngày được chọn ' +
      '(1 = thứ Hai … 7 = Chủ nhật), kèm đơn giá/giờ (VND) cho cả hai hình thức ngồi. Bảng phải phủ kín ' +
      '00:00–24:00 mỗi ngày, không chồng giờ. Khung và giá cũ bị xóa mềm; có hiệu lực ngay cho mọi lần ' +
      'check-out sau đó, kể cả khách đang ngồi; hóa đơn đã lập giữ giá cũ. Trả bảng giá mới.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['slots'],
      properties: {
        slots: {
          type: 'array',
          items: {
            type: 'object',
            required: ['name', 'startTime', 'endTime', 'days', 'prices'],
            properties: {
              name: { type: 'string', example: 'Giờ vắng' },
              startTime: { type: 'string', example: '00:00' },
              endTime: { type: 'string', example: '16:00' },
              days: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 7 }, example: [1, 2, 3, 4, 5, 6, 7] },
              prices: {
                type: 'object',
                required: ['laptop', 'no_laptop'],
                properties: {
                  laptop: { type: 'integer', example: 7000 },
                  no_laptop: { type: 'integer', example: 4000 },
                },
              },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Dữ liệu sai, hoặc bảng giá còn hở giờ / chồng giờ' })
  @ApiResponse({ status: 404, description: 'Không có chi nhánh' })
  replaceTable(
    @CurrentUser() user: AuthUser,
    @Param('branchId', { schema: idSchema }) branchId: string,
    @Body({ schema: replacePriceTableSchema }) body: ReplacePriceTableDto,
  ) {
    return this.priceTable.replaceTable(user, branchId, body);
  }
}
