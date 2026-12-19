import type { PrismaService } from '../prisma/prisma.service';
import { InMemoryOccupancyBus, type OccupancyBus } from './occupancy-bus';
import { OCCUPANCY_CACHE_TTL_MS, OccupancyService } from './occupancy.service';
import type { BranchOccupancy, OccupancySnapshot } from './occupancy.types';

const ORG = '00000000-0000-4000-a000-000000000001';

function branch(activeSessions: number): BranchOccupancy {
  return {
    branchId: '00000000-0000-4000-b000-000000000001',
    branchCode: 'HCM',
    branchName: 'Basement TP.HCM',
    capacity: 40,
    activeSessions,
    freeSeats: 40 - activeSessions,
  };
}

describe('OccupancyService', () => {
  let rows: { observed_at: Date; branches: BranchOccupancy[] }[];
  let withContext: jest.Mock;
  let bus: OccupancyBus;
  let service: OccupancyService;
  let changes: OccupancySnapshot[];

  /** Lần truy vấn DB kế tiếp trả `active` phiên, đếm lúc `at`. */
  function dbReturns(active: number, at = new Date()) {
    rows = [{ observed_at: at, branches: [branch(active)] }];
  }

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-11-29T08:00:00Z') });
    dbReturns(0);
    const queryRaw = jest.fn(() => Promise.resolve(rows));
    withContext = jest.fn((_ctx: unknown, cb: (tx: unknown) => unknown) => cb({ $queryRaw: queryRaw }));
    bus = new InMemoryOccupancyBus();
    service = new OccupancyService({ withContext } as unknown as PrismaService, bus);
    service.onModuleInit();
    changes = [];
    service.changes$.subscribe((s) => changes.push(s));
  });

  afterEach(() => jest.useRealTimers());

  it('lần đọc đầu truy vấn DB không kèm người dùng; các lần sau lấy từ bộ đệm', async () => {
    const first = await service.getSnapshot(ORG);
    const second = await service.getSnapshot(ORG);

    expect(first.branches[0].freeSeats).toBe(40);
    expect(second).toBe(first);
    expect(withContext).toHaveBeenCalledTimes(1);
    expect(withContext).toHaveBeenCalledWith({ organizationId: ORG }, expect.any(Function));
  });

  it('nhiều lời gọi cùng lúc khi bộ đệm trống chỉ tốn một truy vấn', async () => {
    await Promise.all([service.getSnapshot(ORG), service.getSnapshot(ORG), service.getSnapshot(ORG)]);
    expect(withContext).toHaveBeenCalledTimes(1);
  });

  it('bộ đệm quá hạn thì lần đọc kế tiếp truy vấn lại DB', async () => {
    await service.getSnapshot(ORG);
    jest.setSystemTime(Date.now() + OCCUPANCY_CACHE_TTL_MS + 1);
    dbReturns(3);

    const refreshed = await service.getSnapshot(ORG);

    expect(withContext).toHaveBeenCalledTimes(2);
    expect(refreshed.branches[0].activeSessions).toBe(3);
  });

  it('không có ai đọc thì không truy vấn DB, dù thời gian trôi qua (không polling)', async () => {
    await service.getSnapshot(ORG);
    jest.advanceTimersByTime(24 * 60 * 60_000);
    expect(withContext).toHaveBeenCalledTimes(1);
  });

  it('publishChange: đếm lại, phát qua bus; bộ đệm và changes$ nhận số mới', async () => {
    await service.getSnapshot(ORG);
    const publish = jest.spyOn(bus, 'publish');
    dbReturns(1, new Date(Date.now() + 1000));

    await service.publishChange(ORG);

    expect(publish).toHaveBeenCalledTimes(1);
    expect((await service.getSnapshot(ORG)).branches[0].activeSessions).toBe(1);
    expect(changes.map((s) => s.branches[0].activeSessions)).toEqual([0, 1]);
    expect(withContext).toHaveBeenCalledTimes(2); // lần đọc cuối lấy từ bộ đệm
  });

  it('publishChange với bus giao tin chậm (Redis): đọc ngay sau đó đã thấy số mới, tin vòng về không đẩy lại', async () => {
    await service.getSnapshot(ORG);
    const delivered: OccupancySnapshot[] = [];
    // Redis: PUBLISH xong là resolve, còn tin đến bộ nghe của chính instance này sau một nhịp.
    const publish = jest.spyOn(bus, 'publish').mockImplementation((snapshot) => {
      delivered.push(snapshot);
      return Promise.resolve();
    });
    dbReturns(1, new Date(Date.now() + 1000));

    await service.publishChange(ORG);
    expect((await service.getSnapshot(ORG)).branches[0].activeSessions).toBe(1);

    publish.mockRestore();
    await bus.publish(delivered[0]); // tin vòng về
    expect(changes.map((s) => s.branches[0].activeSessions)).toEqual([0, 1]);
  });

  it('bỏ qua tin cũ đến muộn', async () => {
    dbReturns(5, new Date('2026-11-29T08:00:10Z'));
    await service.getSnapshot(ORG);

    await bus.publish({
      organizationId: ORG,
      branches: [branch(4)],
      observedAt: '2026-11-29T08:00:05.000Z',
    });

    expect((await service.getSnapshot(ORG)).branches[0].activeSessions).toBe(5);
  });

  it('số không đổi thì không đẩy lại xuống client', async () => {
    await service.getSnapshot(ORG);
    dbReturns(0, new Date(Date.now() + 1000));
    await service.publishChange(ORG);
    expect(changes).toHaveLength(1);
  });

  it('mất Redis: không ném lỗi, instance này vẫn cập nhật bộ đệm', async () => {
    jest.spyOn(bus, 'publish').mockRejectedValue(new Error('Connection is closed.'));
    dbReturns(2);

    await expect(service.publishChange(ORG)).resolves.toBeUndefined();
    expect((await service.getSnapshot(ORG)).branches[0].activeSessions).toBe(2);
  });

  it('DB lỗi khi đếm lại: không ném lỗi, xóa bộ đệm để lần đọc sau hỏi lại DB', async () => {
    await service.getSnapshot(ORG);
    withContext.mockRejectedValueOnce(new Error('timeout'));

    await expect(service.publishChange(ORG)).resolves.toBeUndefined();
    await service.getSnapshot(ORG);
    expect(withContext).toHaveBeenCalledTimes(3);
  });
});
