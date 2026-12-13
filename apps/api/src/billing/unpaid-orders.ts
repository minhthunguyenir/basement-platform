import type { Prisma } from '@prisma/client';

/**
 * Đơn canteen (phân hệ D) gắn vào phiên ngồi mà chưa thanh toán: đơn `open` có hóa đơn `unpaid`.
 * Mỗi đơn vẫn có hóa đơn riêng (lập ở Quầy bán hàng). Khi check-out, quầy check-in thu một lần cả tiền ngồi
 * và các hóa đơn này (InvoicesService.confirmPayment); cũng có thể thu riêng từng đơn ở Quầy bán hàng.
 */
export const unpaidOrdersArgs = {
  where: { status: 'open' },
  orderBy: { created_at: 'asc' },
  select: {
    id: true,
    created_at: true,
    invoices: {
      where: { status: 'unpaid' },
      select: { id: true, code: true, total_amount: true },
    },
    order_items: {
      where: { status: 'active' },
      orderBy: { created_at: 'asc' },
      select: { quantity: true, unit_price: true, products: { select: { name: true } } },
    },
  },
} satisfies Prisma.seat_sessions$ordersArgs;

type UnpaidOrderRow = Prisma.ordersGetPayload<{ select: (typeof unpaidOrdersArgs)['select'] }>;

/** Một đơn canteen chưa trả: hóa đơn riêng của đơn và các món (đơn giá đã chụp lúc gọi). */
export interface UnpaidOrderView {
  orderId: string;
  invoiceId: string;
  invoiceCode: string;
  /** VND, tổng tiền hóa đơn của đơn. */
  amount: number;
  createdAt: Date;
  items: { name: string; quantity: number; unitPrice: number }[];
}

/** Số đơn, tổng tiền (VND) còn nợ và danh sách đơn (cũ nhất trước). */
export interface UnpaidOrdersView {
  count: number;
  amount: number;
  orders: UnpaidOrderView[];
}

export function summarizeUnpaidOrders(rows: UnpaidOrderRow[]): UnpaidOrdersView {
  const orders: UnpaidOrderView[] = [];
  for (const row of rows) {
    // Mỗi đơn có tối đa một hóa đơn chưa thu (hóa đơn cũ bị hủy thì POS lập lại).
    const invoice = row.invoices[0];
    if (!invoice) continue;
    orders.push({
      orderId: row.id,
      invoiceId: invoice.id,
      invoiceCode: invoice.code,
      amount: Number(invoice.total_amount),
      createdAt: row.created_at,
      items: row.order_items.map((item) => ({
        name: item.products.name,
        quantity: item.quantity,
        unitPrice: Number(item.unit_price),
      })),
    });
  }
  return { count: orders.length, amount: orders.reduce((sum, o) => sum + o.amount, 0), orders };
}
