import { z } from 'zod';

export const paymentMethodSchema = z.enum(['cash', 'bank_transfer']);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/**
 * Xác nhận đã thu tiền: tiền mặt hoặc chuyển khoản (nhân viên tự đối chiếu).
 * Thu một lần ở check-out: gửi kèm `orderInvoiceIds` (hóa đơn các đơn canteen chưa trả mà modal đang hiện) và
 * `expectedTotal` (tổng tiền modal đang hiện). Không gửi thì chỉ thu hóa đơn phiên ngồi như trước.
 */
export const confirmPaymentSchema = z
  .object({
    method: paymentMethodSchema,
    orderInvoiceIds: z
      .array(z.guid('Id hóa đơn canteen không hợp lệ'))
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length, { message: 'Hóa đơn canteen bị trùng' })
      .optional(),
    expectedTotal: z.number().int('Tổng tiền phải là số nguyên (VND)').min(0).optional(),
  })
  .strict();
export type ConfirmPaymentDto = z.infer<typeof confirmPaymentSchema>;
