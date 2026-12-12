// Khớp với DTO của apps/api/src/seat-sessions (seat-sessions.service.ts, seat-sessions.schemas.ts).
import type { Invoice, UnpaidOrders } from "./billing";
import type { SeatingType } from "./pricing";

export interface SeatSession {
  id: string;
  branchId: string;
  seatingType: SeatingType;
  status: "active" | "closed" | "void";
  startedAt: string;
  endedAt: string | null;
  closedAt: string | null;
  closeType: "normal" | "manual" | null;
  closeReason: string | null;
  voidReason: string | null;
  customer: { id: string; fullName: string | null; phone: string | null; memberCode: string; isGuest: boolean };
  /** Gói tháng gắn lúc check-in (phủ cả phiên); endsOn dạng YYYY-MM-DD. */
  membership: { id: string; endsOn: string } | null;
  /** Đơn canteen gắn vào phiên chưa thanh toán (thu ở Quầy bán hàng). */
  unpaidOrders: UnpaidOrders;
}

/** Phiên vừa đóng (check-out, đóng thủ công, hủy) kèm hóa đơn; hủy phiên thì invoice = null. */
export interface ClosedSeatSession extends SeatSession {
  invoice: Invoice | null;
}

export interface CheckInPayload {
  seatingType: SeatingType;
  memberCode?: string;
  guest?: { phone?: string; fullName?: string };
}
