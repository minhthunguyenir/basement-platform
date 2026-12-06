import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { type PricedTimeSlot, PricingError, localDate, priceSession } from '../pricing/pricing.engine';
import { generateInvoiceCode } from './invoice-code';

type Tx = Prisma.TransactionClient;

/** Phiên vừa đóng, cần tính tiền. */
export interface ClosedSession {
  id: string;
  organization_id: string;
  branch_id: string;
  customer_id: string;
  seating_type: 'laptop' | 'no_laptop';
  membership_id: string | null;
  started_at: Date;
  ended_at: Date;
}

/**
 * C. Tính tiền phiên ngồi bằng bộ tính giá (pricing.engine) và ghi kết quả vào DB.
 * Mọi hàm nhận giao dịch của nghiệp vụ gọi nó (check-in/check-out), nên lỗi ở đây hủy cả thao tác.
 */
@Injectable()
export class SeatBillingService {
  /**
   * Gói tháng còn hiệu lực của khách vào ngày `at` (giờ Việt Nam). Chỉ có một loại gói, phủ mọi hình thức
   * ngồi, nên không xét seating_type. Có nhiều gói thì lấy gói hết hạn muộn nhất.
   */
  findActiveMembership(tx: Tx, customerId: string, at: Date) {
    const day = new Date(`${localDate(at)}T00:00:00Z`);
    return tx.memberships.findFirst({
      where: { customer_id: customerId, status: 'active', starts_on: { lte: day }, ends_on: { gte: day } },
      orderBy: { ends_on: 'desc' },
      select: { id: true, ends_on: true },
    });
  }

  /**
   * Tách phiên thành đoạn, ghi seat_session_segments và lập hóa đơn phiên ngồi.
   * Hóa đơn 0đ (gói tháng phủ hết, hoặc phiên 0 giây) ghi `paid` luôn, không có payment.
   * Thiếu khung giờ hoặc đơn giá: báo 409 và cả thao tác check-out bị hủy (phiên vẫn mở).
   *
   * order_amount = 0: đơn canteen gắn vào phiên (phân hệ D) sẽ được cộng vào sau.
   */
  async billSession(tx: Tx, session: ClosedSession, createdBy: string, now: Date): Promise<string> {
    const timeSlots = await this.loadPricedSlots(tx, session.branch_id);
    let result;
    try {
      result = priceSession({
        startedAt: session.started_at,
        endedAt: session.ended_at,
        seatingType: session.seating_type,
        timeSlots,
        coveredByMembership: session.membership_id !== null,
      });
    } catch (error) {
      if (error instanceof PricingError) {
        throw new ConflictException(`Không tính được tiền phiên ngồi: ${error.message} Hãy báo quản lý cấu hình bảng giá.`);
      }
      throw error;
    }

    if (result.segments.length > 0) {
      await tx.seat_session_segments.createMany({
        data: result.segments.map((s) => ({
          organization_id: session.organization_id,
          branch_id: session.branch_id,
          seat_session_id: session.id,
          time_slot_id: s.timeSlotId,
          started_at: s.startedAt,
          ended_at: s.endedAt,
          price_per_hour: s.pricePerHour,
          amount: s.amount,
          is_covered_by_membership: s.isCoveredByMembership,
        })),
      });
    }

    const paid = result.seatAmount === 0n;
    const invoice = await tx.invoices.create({
      data: {
        organization_id: session.organization_id,
        branch_id: session.branch_id,
        customer_id: session.customer_id,
        seat_session_id: session.id,
        code: generateInvoiceCode(now),
        seat_amount: result.seatAmount,
        order_amount: 0n,
        total_amount: result.seatAmount,
        status: paid ? 'paid' : 'unpaid',
        paid_at: paid ? now : null,
        created_by: createdBy,
      },
      select: { id: true },
    });
    return invoice.id;
  }

  /** Khung giờ còn hiệu lực của chi nhánh kèm đơn giá. Giờ đọc bằng EXTRACT(EPOCH …) để giữ được 24:00. */
  private async loadPricedSlots(tx: Tx, branchId: string): Promise<PricedTimeSlot[]> {
    const rows = await tx.$queryRaw<
      {
        id: string;
        day_of_week: number;
        start_second: number;
        end_second: number;
        seating_type: 'laptop' | 'no_laptop' | null;
        price_per_hour: bigint | null;
      }[]
    >`
      SELECT t.id, t.day_of_week,
             EXTRACT(EPOCH FROM t.start_time)::int AS start_second,
             EXTRACT(EPOCH FROM t.end_time)::int AS end_second,
             p.seating_type, p.price_per_hour
      FROM time_slots t
      LEFT JOIN price_rules p ON p.time_slot_id = t.id AND p.deleted_at IS NULL
      WHERE t.branch_id = ${branchId}::uuid AND t.deleted_at IS NULL`;

    const slots = new Map<string, PricedTimeSlot>();
    for (const row of rows) {
      let slot = slots.get(row.id);
      if (!slot) {
        slot = {
          timeSlotId: row.id,
          dayOfWeek: row.day_of_week,
          startSecond: row.start_second,
          endSecond: row.end_second,
          pricePerHour: {},
        };
        slots.set(row.id, slot);
      }
      if (row.seating_type && row.price_per_hour !== null) {
        slot.pricePerHour[row.seating_type] = row.price_per_hour;
      }
    }
    return [...slots.values()];
  }
}
