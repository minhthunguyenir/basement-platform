import type { UnpaidOrders } from "@/types/billing";
import { formatVnd } from "../branches/format";

/** Cảnh báo khách còn đơn canteen gắn vào phiên chưa thanh toán; tiền canteen thu ở Quầy bán hàng (phân hệ D). */
export function UnpaidOrdersNotice({ orders }: { orders: UnpaidOrders }) {
  if (orders.count === 0) return null;
  return (
    <p role="alert" className="border border-signal bg-signal/10 px-3 py-2 text-sm text-signal">
      Khách còn <span className="font-mono font-semibold">{orders.count}</span> đơn canteen chưa thanh toán (
      <span className="font-mono font-semibold">{formatVnd(orders.amount)}</span>): thu ở Quầy bán hàng.
    </p>
  );
}

/** Cùng nội dung, dạng chuỗi (cho hộp xác nhận chỉ nhận text). */
export function unpaidOrdersText(orders: UnpaidOrders): string {
  return orders.count === 0
    ? ""
    : `Khách còn ${orders.count} đơn canteen chưa thanh toán (${formatVnd(orders.amount)}): thu ở Quầy bán hàng.`;
}
