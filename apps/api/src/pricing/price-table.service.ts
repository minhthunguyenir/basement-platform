import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { RlsContextService } from '../auth/rls-context.service';
import type { AuthUser } from '../auth/auth.types';
import { isUniqueViolation } from '../common/prisma-errors';
import { formatSecondOfDay } from './pricing.engine';
import type { UpdatePricesDto } from './price-table.schemas';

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
 * Sửa đơn giá: quản lý chi nhánh đó hoặc chủ chuỗi (guard API + RLS app.can_manage_branch).
 * Đổi giá có hiệu lực ngay cho mọi lần check-out sau đó; hóa đơn đã lập giữ giá cũ (đã chụp vào các đoạn).
 * Khung giờ chưa sửa được qua API (ngoài phạm vi Sprint 3).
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

  updatePrices(user: AuthUser, branchId: string, dto: UpdatePricesDto): Promise<PriceTableSlot[]> {
    return this.rls.run(async (tx) => {
      await this.assertBranchExists(tx, branchId);
      const slotIds = [...new Set(dto.prices.map((p) => p.timeSlotId))];
      const slots = await tx.time_slots.findMany({
        where: { id: { in: slotIds }, branch_id: branchId, deleted_at: null },
        select: { id: true },
      });
      if (slots.length !== slotIds.length) {
        throw new NotFoundException('Có khung giờ không thuộc chi nhánh này hoặc đã bị xóa.');
      }

      for (const price of dto.prices) {
        const existing = await tx.price_rules.findFirst({
          where: { time_slot_id: price.timeSlotId, seating_type: price.seatingType, deleted_at: null },
          select: { id: true, price_per_hour: true },
        });
        const amount = BigInt(price.pricePerHour);
        if (existing) {
          if (existing.price_per_hour !== amount) {
            await tx.price_rules.update({ where: { id: existing.id }, data: { price_per_hour: amount } });
          }
          continue;
        }
        try {
          await tx.price_rules.create({
            data: {
              organization_id: user.organizationId,
              branch_id: branchId,
              time_slot_id: price.timeSlotId,
              seating_type: price.seatingType,
              price_per_hour: amount,
            },
          });
        } catch (error) {
          // uq_price_rules: người khác vừa đặt giá cho cùng khung giờ × hình thức ngồi.
          if (isUniqueViolation(error)) {
            throw new ConflictException('Bảng giá vừa được người khác sửa. Tải lại rồi thử lại.');
          }
          throw error;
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
