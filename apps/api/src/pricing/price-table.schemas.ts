import { z } from 'zod';
import { seatingTypeSchema } from '../seat-sessions/seat-sessions.schemas';

/** Đơn giá/giờ (VND): số nguyên không âm, tối đa 10 triệu để không gõ nhầm thêm số 0. */
const pricePerHourSchema = z
  .number({ message: 'Đơn giá phải là số' })
  .int('Đơn giá phải là số nguyên (VND)')
  .min(0, 'Đơn giá không được âm')
  .max(10_000_000, 'Đơn giá tối đa 10.000.000 ₫/giờ');

/** Sửa đơn giá: mỗi dòng là một cặp khung giờ × hình thức ngồi. Đổi giá có hiệu lực ngay. */
export const updatePricesSchema = z
  .object({
    prices: z
      .array(
        z
          .object({
            timeSlotId: z.guid('Id khung giờ không hợp lệ'),
            seatingType: seatingTypeSchema,
            pricePerHour: pricePerHourSchema,
          })
          .strict(),
      )
      .min(1, 'Cần ít nhất một đơn giá')
      .max(200),
  })
  .strict()
  .refine(
    (body) => new Set(body.prices.map((p) => `${p.timeSlotId}:${p.seatingType}`)).size === body.prices.length,
    { message: 'Mỗi cặp khung giờ × hình thức ngồi chỉ được gửi một lần' },
  );
export type UpdatePricesDto = z.infer<typeof updatePricesSchema>;
