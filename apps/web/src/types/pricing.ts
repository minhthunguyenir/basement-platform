// Khớp với DTO của apps/api/src/pricing (price-table.service.ts, price-table.schemas.ts)
// và apps/api/src/memberships (memberships.service.ts, memberships.schemas.ts).
import type { Invoice, PaymentMethod } from "./billing";

export type SeatingType = "laptop" | "no_laptop";

/** Một khung giờ của chi nhánh kèm đơn giá/giờ (VND); null = chưa đặt giá. */
export interface PriceTableSlot {
  timeSlotId: string;
  name: string;
  /** 1 = thứ Hai … 7 = Chủ nhật. */
  dayOfWeek: number;
  /** HH:MM, giờ Việt Nam. */
  startTime: string;
  /** HH:MM; "24:00" = hết ngày. */
  endTime: string;
  prices: Record<SeatingType, number | null>;
}

export interface UpdatePricesPayload {
  prices: { timeSlotId: string; seatingType: SeatingType; pricePerHour: number }[];
}

export interface MembershipPlan {
  id: string;
  name: string;
  durationDays: number;
  /** VND */
  price: number;
}

/** Gói khách đã mua. Ngày dạng YYYY-MM-DD, tính cả ngày cuối. */
export interface Membership {
  id: string;
  planName: string;
  startsOn: string;
  endsOn: string;
  status: "pending" | "active" | "cancelled";
  /** Còn hiệu lực hôm nay: check-in hôm nay được gói phủ. */
  activeToday: boolean;
}

export interface SellMembershipPayload {
  customerId: string;
  planId: string;
  method: PaymentMethod;
}

export interface SellMembershipResponse {
  membership: Membership;
  invoice: Invoice;
}
