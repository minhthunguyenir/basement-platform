import type { OccupancySnapshot } from './occupancy.types';

export type OccupancyHandler = (snapshot: OccupancySnapshot) => void;

/**
 * Kênh phát sự kiện "số chỗ đã đổi" giữa các instance API.
 * Instance nào cũng nghe kênh, kể cả instance vừa phát, nên mọi instance cập nhật bộ đệm
 * và đẩy xuống trình duyệt theo cùng một đường.
 */
export abstract class OccupancyBus {
  /** Phát tin. Ném lỗi khi không gửi được (vd. mất kết nối Redis). */
  abstract publish(snapshot: OccupancySnapshot): Promise<void>;
  /** Đăng ký nhận tin. */
  abstract subscribe(handler: OccupancyHandler): void;
}

/** Bus trong bộ nhớ: đủ khi chỉ có một instance API (và cho test). */
export class InMemoryOccupancyBus extends OccupancyBus {
  private readonly handlers = new Set<OccupancyHandler>();

  publish(snapshot: OccupancySnapshot): Promise<void> {
    for (const handler of this.handlers) {
      handler(snapshot);
    }
    return Promise.resolve();
  }

  subscribe(handler: OccupancyHandler): void {
    this.handlers.add(handler);
  }
}
