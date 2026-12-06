import { z } from 'zod';

export const paymentMethodSchema = z.enum(['cash', 'bank_transfer']);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/** Xác nhận đã thu tiền: tiền mặt hoặc chuyển khoản (nhân viên tự đối chiếu). */
export const confirmPaymentSchema = z.object({ method: paymentMethodSchema }).strict();
export type ConfirmPaymentDto = z.infer<typeof confirmPaymentSchema>;
