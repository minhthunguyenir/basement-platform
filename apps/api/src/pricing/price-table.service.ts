import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { RlsContextService } from '../auth/rls-context.service';
import type { AuthUser } from '../auth/auth.types';
import { formatSecondOfDay } from './pricing.engine';
import { coverageProblems } from './price-table.coverage';
import type { ReplacePriceTableDto } from './price-table.schemas';

type Tx = Prisma.TransactionClient;

/** Một khung giờ của chi nhánh kèm đơn giá/giờ theo hình thức ngồi (null = chưa đặt giá). */
export interface PriceTableSlot {
  timeSlotId: string;
  name: string;
  /** 1 = thứ Hai … 7 = Chủ nhật. */
  dayOfWeek: number;
  /** HH:MM, giờ Việt Nam. */
  startTime: string;
  /** HH:MM; 24:00 = hết ngày. */
  endTime: string;
  prices: { laptop: number | null; no_laptop: number | null };
}

/**
 * C. Bảng giá của chi nhánh: khung giờ (time_slots) × hình thức ngồi (price_rules).
 * Xem: mọi người đã đăng nhập (bảng giá công khai trong tổ chức theo RLS).
 * Sửa (thay cả bảng): quản lý chi nhánh đó hoặc chủ chuỗi (guard API + RLS app.can_manage_branch).
 * Bảng mới có hiệu lực ngay cho mọi lần check-out sau đó, kể cả khách đang ngồi; hóa đơn đã lập giữ giá cũ
 * (đã chụp vào các đoạn).
 */
@Injectable()
export class PriceTableService {
  constructor(private readonly rls: RlsContextService) {}

  getTable(branchId: string): Promise<PriceTableSlot[]> {
    return this.rls.run(async (tx) => {
      await this.assertBranchExists(tx, branchId);
      return this.loadTable(tx, branchId);
    });
  }

  /**
   * Thay cả bảng giá: xóa mềm mọi khung giờ và đơn giá đang dùng, rồi tạo lại theo bảng gửi lên.
   * Bảng phải phủ kín 00:00–24:00 từng ngày. Các đoạn phiên đã tính tiền vẫn trỏ tới khung cũ (đã xóa mềm).
   * Khóa theo chi nhánh để hai người lưu cùng lúc thì người sau ghi đè người trước, không lỗi chồng giờ.
   */
  replaceTable(user: AuthUser, branchId: string, dto: ReplacePriceTableDto): Promise<PriceTableSlot[]> {
    const problems = coverageProblems(dto.slots);
    if (problems.length > 0) {
      throw new BadRequestException(`Bảng giá phải phủ kín 00:00–24:00 mỗi ngày. ${problems.join('; ')}.`);
    }

    return this.rls.run(async (tx) => {
      await this.assertBranchExists(tx, branchId);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`price-table:${branchId}`}, 0))`;

      const now = new Date();
      await tx.price_rules.updateMany({ where: { branch_id: branchId, deleted_at: null }, data: { deleted_at: now } });
      await tx.time_slots.updateMany({ where: { branch_id: branchId, deleted_at: null }, data: { deleted_at: now } });

      for (const row of dto.slots) {
        for (const day of row.days) {
          // SQL thô vì Prisma đọc/ghi cột time qua Date, không biểu diễn được 24:00.
          const [slot] = await tx.$queryRaw<{ id: string }[]>`
            INSERT INTO time_slots (organization_id, branch_id, name, day_of_week, start_time, end_time)
            VALUES (${user.organizationId}::uuid, ${branchId}::uuid, ${row.name}, ${day}::smallint,
                    ${row.startTime}::time, ${row.endTime}::time)
            RETURNING id`;
          await tx.price_rules.createMany({
            data: (['laptop', 'no_laptop'] as const).map((seating) => ({
              organization_id: user.organizationId,
              branch_id: branchId,
              time_slot_id: slot.id,
              seating_type: seating,
              price_per_hour: BigInt(row.prices[seating]),
            })),
          });
        }
      }
      return this.loadTable(tx, branchId);
    });
  }

  private async loadTable(tx: Tx, branchId: string): Promise<PriceTableSlot[]> {
    const rows = await tx.$queryRaw<
      {
        id: string;
        name: string;
        day_of_week: number;
        start_second: number;
        end_second: number;
        laptop: bigint | null;
        no_laptop: bigint | null;
      }[]
    >`
      SELECT t.id, t.name, t.day_of_week,
             EXTRACT(EPOCH FROM t.start_time)::int AS start_second,
             EXTRACT(EPOCH FROM t.end_time)::int AS end_second,
             max(p.price_per_hour) FILTER (WHERE p.seating_type = 'laptop') AS laptop,
             max(p.price_per_hour) FILTER (WHERE p.seating_type = 'no_laptop') AS no_laptop
      FROM time_slots t
      LEFT JOIN price_rules p ON p.time_slot_id = t.id AND p.deleted_at IS NULL
      WHERE t.branch_id = ${branchId}::uuid AND t.deleted_at IS NULL
      GROUP BY t.id
      ORDER BY t.day_of_week, t.start_time`;
    return rows.map((row) => ({
      timeSlotId: row.id,
      name: row.name,
      dayOfWeek: row.day_of_week,
      startTime: formatSecondOfDay(row.start_second),
      endTime: formatSecondOfDay(row.end_second),
      prices: {
        laptop: row.laptop === null ? null : Number(row.laptop),
        no_laptop: row.no_laptop === null ? null : Number(row.no_laptop),
      },
    }));
  }

  private async assertBranchExists(tx: Tx, branchId: string): Promise<void> {
    const branch = await tx.branches.findFirst({ where: { id: branchId, deleted_at: null }, select: { id: true } });
    if (!branch) {
      throw new NotFoundException('Không tìm thấy chi nhánh.');
    }
  }
}
