import { Logger, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { OccupancyBus, type OccupancyHandler } from './occupancy-bus';
import { occupancySnapshotSchema, type OccupancySnapshot } from './occupancy.types';

/** Kênh Redis cho tin "số chỗ đã đổi". */
export const OCCUPANCY_CHANNEL = 'basement:occupancy';

/**
 * Bus qua Redis Pub/Sub, cho nhiều instance API. Pub/Sub không lưu tin: instance nào đang
 * mất kết nối thì lỡ tin đó. Vì tin luôn chứa con số đầy đủ (không phải +1/−1) và bộ đệm có
 * hạn 5 phút, tin sau hoặc lần đọc DB kế tiếp sẽ sửa lại.
 *
 * Cần hai kết nối: kết nối đã SUBSCRIBE thì không gửi được lệnh PUBLISH.
 */
export class RedisOccupancyBus extends OccupancyBus implements OnModuleDestroy {
  private readonly logger = new Logger(RedisOccupancyBus.name);
  private readonly publisher: Redis;
  private readonly subscriber: Redis;
  private readonly handlers = new Set<OccupancyHandler>();
  /** Kết nối đang lỗi; chỉ ghi log khi trạng thái đổi, tránh mỗi lần thử lại một dòng. */
  private readonly failing = new Set<string>();

  constructor(
    url: string,
    private readonly channel: string = OCCUPANCY_CHANNEL,
  ) {
    super();
    // Không xếp hàng lệnh khi mất kết nối: PUBLISH báo lỗi ngay, không làm treo request check-in.
    this.publisher = new Redis(url, { enableOfflineQueue: false, maxRetriesPerRequest: 1 });
    // Kết nối nghe giữ hàng đợi để lệnh SUBSCRIBE chờ đến khi nối được; nối lại thì tự đăng ký lại.
    this.subscriber = new Redis(url);
    this.watch(this.publisher, 'publisher');
    this.watch(this.subscriber, 'subscriber');

    this.subscriber.on('message', (receivedChannel: string, raw: string) => {
      if (receivedChannel === this.channel) {
        this.dispatch(raw);
      }
    });
    void this.subscriber.subscribe(this.channel).catch((error: Error) => {
      this.logger.error(`Không đăng ký được kênh ${this.channel}: ${error.message}`);
    });
  }

  async publish(snapshot: OccupancySnapshot): Promise<void> {
    await this.publisher.publish(this.channel, JSON.stringify(snapshot));
  }

  subscribe(handler: OccupancyHandler): void {
    this.handlers.add(handler);
  }

  onModuleDestroy(): void {
    this.publisher.disconnect();
    this.subscriber.disconnect();
  }

  private dispatch(raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.logger.warn('Bỏ qua tin không phải JSON trên kênh số chỗ trống.');
      return;
    }
    const result = occupancySnapshotSchema.safeParse(parsed);
    if (!result.success) {
      this.logger.warn('Bỏ qua tin sai định dạng trên kênh số chỗ trống.');
      return;
    }
    for (const handler of this.handlers) {
      handler(result.data);
    }
  }

  /** Ghi log khi kết nối lỗi và khi nối lại. Không in URL vì có thể chứa mật khẩu. */
  private watch(client: Redis, name: string): void {
    client.on('error', (error: Error) => {
      if (!this.failing.has(name)) {
        this.failing.add(name);
        this.logger.warn(`Redis (${name}) lỗi kết nối: ${error.message}. Đang thử lại.`);
      }
    });
    client.on('ready', () => {
      if (this.failing.delete(name)) {
        this.logger.log(`Redis (${name}) đã kết nối lại.`);
      }
    });
  }
}
