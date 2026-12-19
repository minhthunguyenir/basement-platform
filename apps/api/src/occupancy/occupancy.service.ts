import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Subject, type Observable } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { OccupancyBus } from './occupancy-bus';
import type { BranchOccupancy, OccupancySnapshot } from './occupancy.types';

/**
 * Bộ đệm cũ hơn mức này thì lần đọc kế tiếp truy vấn lại DB. Đây là lưới an toàn cho thay đổi
 * không đi qua API (seed, Prisma Studio); bình thường bộ đệm được cập nhật bằng sự kiện.
 */
export const OCCUPANCY_CACHE_TTL_MS = 5 * 60_000;

interface CacheEntry {
  snapshot: OccupancySnapshot;
  storedAt: number;
}

interface OccupancyRow {
  observed_at: Date;
  branches: BranchOccupancy[];
}

/**
 * Số chỗ trống theo hướng sự kiện, không dò DB định kỳ:
 * - Đọc (REST công khai, client WebSocket mới nối): lấy từ bộ đệm; chỉ truy vấn DB khi bộ đệm
 *   trống (vd. API vừa khởi động) hoặc quá OCCUPANCY_CACHE_TTL_MS.
 * - Ghi (check-in, check-out, đóng/hủy phiên): sau khi giao dịch commit, đếm lại một lần, cập nhật
 *   bộ đệm của instance đang xử lý rồi phát lên bus. Mọi instance nhận tin, cập nhật bộ đệm và đẩy qua `changes$`.
 * DB vẫn là nguồn sự thật: bộ đệm mất khi khởi động lại thì nạp lại từ DB.
 */
@Injectable()
export class OccupancyService implements OnModuleInit {
  private readonly logger = new Logger(OccupancyService.name);
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<OccupancySnapshot>>();
  private readonly changes = new Subject<OccupancySnapshot>();

  /** Số chỗ mới của một tổ chức, mỗi khi bộ đệm nhận được con số khác. */
  readonly changes$: Observable<OccupancySnapshot> = this.changes.asObservable();

  constructor(
    private readonly prisma: PrismaService,
    private readonly bus: OccupancyBus,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe((snapshot) => this.apply(snapshot));
  }

  /** Số chỗ hiện tại của tổ chức. Nhiều lời gọi cùng lúc khi bộ đệm trống chỉ tốn một truy vấn. */
  getSnapshot(organizationId: string): Promise<OccupancySnapshot> {
    const cached = this.cache.get(organizationId);
    if (cached && Date.now() - cached.storedAt < OCCUPANCY_CACHE_TTL_MS) {
      return Promise.resolve(cached.snapshot);
    }
    let pending = this.inflight.get(organizationId);
    if (!pending) {
      pending = this.query(organizationId)
        .then((snapshot) => {
          this.apply(snapshot);
          // Nếu trong lúc truy vấn có tin mới hơn từ bus thì bộ đệm đang giữ tin đó.
          return this.cache.get(organizationId)?.snapshot ?? snapshot;
        })
        .finally(() => this.inflight.delete(organizationId));
      this.inflight.set(organizationId, pending);
    }
    return pending;
  }

  /**
   * Gọi SAU KHI giao dịch đã commit (không gọi bên trong giao dịch, kẻo phát con số của một
   * giao dịch có thể bị rollback). Không bao giờ ném lỗi: thao tác tại quầy đã thành công,
   * lỗi phát tin chỉ làm dashboard chậm cập nhật.
   */
  async publishChange(organizationId: string): Promise<void> {
    let snapshot: OccupancySnapshot;
    try {
      snapshot = await this.query(organizationId);
    } catch (error) {
      this.logger.warn(`Không đếm lại được số chỗ: ${(error as Error).message}`);
      this.cache.delete(organizationId); // lần đọc sau sẽ hỏi lại DB
      return;
    }
    // Cập nhật bộ đệm của instance này ngay, không chờ tin vòng về từ Redis: response của thao tác tại quầy
    // trả về trước khi Redis kịp giao tin, và lần đọc ngay sau đó phải thấy số mới. Tin vòng về sau đó có cùng
    // observedAt và cùng số nên không đẩy lại xuống client. Mất Redis thì ít nhất instance này vẫn đúng.
    this.apply(snapshot);
    try {
      await this.bus.publish(snapshot);
    } catch (error) {
      this.logger.warn(`Không phát được tin số chỗ: ${(error as Error).message}`);
    }
  }

  /** Nhận một con số mới (từ bus hoặc từ DB). Bỏ qua tin cũ hơn tin đang giữ. */
  private apply(snapshot: OccupancySnapshot): void {
    const current = this.cache.get(snapshot.organizationId);
    if (current && Date.parse(snapshot.observedAt) < Date.parse(current.snapshot.observedAt)) {
      return;
    }
    this.cache.set(snapshot.organizationId, { snapshot, storedAt: Date.now() });
    if (!current || !sameBranches(current.snapshot.branches, snapshot.branches)) {
      this.changes.next(snapshot);
    }
  }

  /** Một truy vấn: số chỗ mọi chi nhánh, kèm mã chi nhánh và thời điểm DB đếm. */
  private async query(organizationId: string): Promise<OccupancySnapshot> {
    // Không gán người dùng: app.branch_occupancy() cho phép cả khách chưa đăng nhập.
    const [row] = await this.prisma.withContext({ organizationId }, (tx) =>
      tx.$queryRaw<OccupancyRow[]>`
        SELECT statement_timestamp() AS observed_at,
               COALESCE(json_agg(json_build_object(
                   'branchId', o.branch_id, 'branchCode', b.code, 'branchName', o.branch_name,
                   'capacity', o.capacity, 'activeSessions', o.active_sessions, 'freeSeats', o.free_seats)
                 ORDER BY o.branch_name), '[]'::json) AS branches
        FROM app.branch_occupancy() o
        JOIN branches b ON b.id = o.branch_id`,
    );
    return { organizationId, branches: row.branches, observedAt: row.observed_at.toISOString() };
  }
}

function sameBranches(a: BranchOccupancy[], b: BranchOccupancy[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
