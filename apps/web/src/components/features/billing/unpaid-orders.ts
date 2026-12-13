import type { UnpaidOrders } from "@/types/billing";
import { formatVnd } from "../branches/format";

/** Câu nhắc trong hộp xác nhận check-out: các đơn canteen chưa trả sẽ được thu cùng tiền ngồi. */
export function unpaidOrdersText(orders: UnpaidOrders): string {
  return orders.count === 0
    ? ""
    : `Hóa đơn sẽ gồm ${orders.count} đơn canteen chưa trả (${formatVnd(orders.amount)}).`;
}
