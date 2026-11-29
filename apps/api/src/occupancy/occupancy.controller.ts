import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { defaultOrganizationId } from '../auth/default-organization';
import { OccupancyService } from './occupancy.service';
import { toPublicOccupancy, type PublicOccupancy } from './occupancy.types';

@Public()
@ApiTags('occupancy')
@Controller('occupancy')
export class OccupancyController {
  constructor(private readonly occupancy: OccupancyService) {}

  @Get()
  @ApiOperation({
    summary: 'Số chỗ trống của các chi nhánh (công khai, không cần đăng nhập)',
    description:
      'Đọc từ bộ đệm, chỉ truy vấn DB khi bộ đệm trống hoặc quá 5 phút. Muốn nhận cập nhật tức thì, ' +
      "nối Socket.IO tới namespace /occupancy (transports: ['websocket']) và nghe sự kiện `occupancy`.",
  })
  @ApiResponse({
    status: 200,
    schema: {
      type: 'object',
      properties: {
        observedAt: { type: 'string', format: 'date-time', description: 'Lúc DB đếm' },
        branches: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              branchId: { type: 'string', format: 'uuid' },
              branchCode: { type: 'string', example: 'HCM' },
              branchName: { type: 'string', example: 'Basement TP.HCM' },
              capacity: { type: 'integer', example: 40 },
              activeSessions: { type: 'integer', example: 12 },
              freeSeats: { type: 'integer', example: 28 },
            },
          },
        },
      },
    },
  })
  async getOccupancy(): Promise<PublicOccupancy> {
    return toPublicOccupancy(await this.occupancy.getSnapshot(defaultOrganizationId()));
  }
}
