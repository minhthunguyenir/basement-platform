import { z } from 'zod';

/** Xác nhận đã thu tiền: tiền mặt hoặc chuyển khoản (nhân viên tự đối chiếu). */
export const confirmPaymentSchema = z.object({ method: z.enum(['cash', 'bank_transfer']) }).strict();
export type ConfirmPaymentDto = z.infer<typeof confirmPaymentSchema>;
