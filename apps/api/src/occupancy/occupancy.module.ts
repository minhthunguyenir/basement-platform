import { Logger, Module } from '@nestjs/common';
import { InMemoryOccupancyBus, OccupancyBus } from './occupancy-bus';
import { OccupancyController } from './occupancy.controller';
import { OccupancyGateway } from './occupancy.gateway';
import { OccupancyService } from './occupancy.service';
import { RedisOccupancyBus } from './redis-occupancy-bus';

/**
 * Chọn bus theo cấu hình: có REDIS_URL thì dùng Redis Pub/Sub, không có thì dùng bộ nhớ.
 * Thiếu Redis không làm API lỗi khi khởi động; chỉ là các instance không báo được cho nhau.
 */
export function createOccupancyBus(redisUrl: string | undefined): OccupancyBus {
  const logger = new Logger('OccupancyBus');
  if (!redisUrl) {
    logger.warn('Chưa cấu hình REDIS_URL: dùng bus trong bộ nhớ (chỉ đúng khi chạy một instance API).');
    return new InMemoryOccupancyBus();
  }
  logger.log('Dùng Redis Pub/Sub cho số chỗ trống.');
  return new RedisOccupancyBus(redisUrl);
}

/** B. Số chỗ trống thời gian thực: REST công khai, WebSocket và kênh Pub/Sub giữa các instance. */
@Module({
  controllers: [OccupancyController],
  providers: [
    { provide: OccupancyBus, useFactory: () => createOccupancyBus(process.env.REDIS_URL) },
    OccupancyService,
    OccupancyGateway,
  ],
  exports: [OccupancyService],
})
export class OccupancyModule {}
