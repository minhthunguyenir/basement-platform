import type { Prisma } from '@prisma/client';

/**
 * Đơn canteen (phân hệ D) gắn vào phiên ngồi mà chưa thanh toán: đơn `open` có hóa đơn `unpaid`.
 * Mỗi đơn có hóa đơn riêng và thu ở Quầy bán hàng; màn quầy check-in chỉ cảnh báo, không thu.
 */
export const unpaidOrdersArgs = {
  where: { status: 'open' },
  select: { invoices: { where: { status: 'unpaid' }, select: { total_amount: true } } },
} satisfies Prisma.seat_sessions$ordersArgs;

type UnpaidOrderRow = Prisma.ordersGetPayload<{ select: (typeof unpaidOrdersArgs)['select'] }>;

/** Số đơn và tổng tiền (VND) còn nợ. */
export interface UnpaidOrdersView {
  count: number;
  amount: number;
}

export function summarizeUnpaidOrders(orders: UnpaidOrderRow[]): UnpaidOrdersView {
  const owing = orders.filter((o) => o.invoices.length > 0);
  const amount = owing.reduce((sum, o) => sum + o.invoices.reduce((s, inv) => s + Number(inv.total_amount), 0), 0);
  return { count: owing.length, amount };
}
