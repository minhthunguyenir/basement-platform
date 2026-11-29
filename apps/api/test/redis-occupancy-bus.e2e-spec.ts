/**
 * Redis Pub/Sub giữa hai instance API (mô phỏng bằng hai bus trong cùng tiến trình).
 * Cần Redis thật (REDIS_URL); không có thì bỏ qua.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { RedisOccupancyBus } from '../src/occupancy/redis-occupancy-bus';
import type { OccupancySnapshot } from '../src/occupancy/occupancy.types';

const redisUrl = process.env.REDIS_URL;
const describeIfRedis = redisUrl ? describe : describe.skip;

describeIfRedis('RedisOccupancyBus (e2e, cần Redis)', () => {
  // Kênh riêng cho mỗi lần chạy, không lẫn với API dev đang chạy trên cùng Redis.
  const channel = `basement:occupancy:test:${randomUUID()}`;
  let instanceA: RedisOccupancyBus;
  let instanceB: RedisOccupancyBus;

  beforeAll(() => {
    instanceA = new RedisOccupancyBus(redisUrl!, channel);
    instanceB = new RedisOccupancyBus(redisUrl!, channel);
  });

  afterAll(() => {
    instanceA.onModuleDestroy();
    instanceB.onModuleDestroy();
  });

  it('tin phát từ instance A đến được cả A và B', async () => {
    const snapshot: OccupancySnapshot = {
      organizationId: '00000000-0000-4000-a000-000000000001',
      branches: [
        {
          branchId: '00000000-0000-4000-b000-000000000001',
          branchCode: 'HCM',
          branchName: 'Basement TP.HCM',
          capacity: 40,
          activeSessions: 3,
          freeSeats: 37,
        },
      ],
      observedAt: new Date().toISOString(),
    };
    const received = (bus: RedisOccupancyBus) =>
      new Promise<OccupancySnapshot>((resolve) => bus.subscribe(resolve));
    const atA = received(instanceA);
    const atB = received(instanceB);

    // Chờ hai kết nối nghe đã SUBSCRIBE xong rồi mới phát (Pub/Sub không giữ tin cho người đến sau).
    await waitForSubscribers(channel, 2);
    await instanceA.publish(snapshot);

    await expect(atA).resolves.toEqual(snapshot);
    await expect(atB).resolves.toEqual(snapshot);
  });
});

async function waitForSubscribers(channel: string, count: number): Promise<void> {
  const probe = new Redis(redisUrl!);
  try {
    for (let i = 0; i < 50; i++) {
      const [, subscribers] = (await probe.pubsub('NUMSUB', channel)) as [string, number];
      if (subscribers >= count) {
        return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Kênh ${channel} chưa đủ ${count} subscriber`);
  } finally {
    probe.disconnect();
  }
}
