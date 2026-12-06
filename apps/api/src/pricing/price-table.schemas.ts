import { z } from 'zod';

/** Đơn giá/giờ (VND): số nguyên không âm, tối đa 10 triệu để không gõ nhầm thêm số 0. */
const pricePerHourSchema = z
  .number({ message: 'Đơn giá phải là số' })
  .int('Đơn giá phải là số nguyên (VND)')
  .min(0, 'Đơn giá không được âm')
  .max(10_000_000, 'Đơn giá tối đa 10.000.000 ₫/giờ');

/** HH:MM từ 00:00 đến 24:00 (24:00 = hết ngày, chỉ dùng cho giờ kết thúc). */
const TIME = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

/** "16:30" → 990 (phút kể từ 00:00). Gọi sau khi đã kiểm tra dạng HH:MM. */
export function toMinute(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Một dòng bảng giá: khung giờ áp dụng cho nhiều ngày trong tuần, kèm đơn giá cho cả hai hình thức ngồi.
 * Lưu thành một time_slots cho mỗi ngày + hai price_rules cho mỗi khung.
 */
const priceTableRowSchema = z
  .object({
    name: z.string().trim().min(1, 'Nhập tên khung giờ').max(50, 'Tên khung giờ tối đa 50 ký tự'),
    startTime: z.string().regex(TIME, 'Giờ bắt đầu dạng HH:MM, từ 00:00 đến 23:59'),
    endTime: z.string().regex(TIME, 'Giờ kết thúc dạng HH:MM, từ 00:01 đến 24:00'),
    /** 1 = thứ Hai … 7 = Chủ nhật. */
    days: z
      .array(z.number().int().min(1).max(7))
      .min(1, 'Chọn ít nhất một ngày áp dụng')
      .refine((days) => new Set(days).size === days.length, { message: 'Ngày áp dụng bị trùng' }),
    prices: z.object({ laptop: pricePerHourSchema, no_laptop: pricePerHourSchema }).strict(),
  })
  .strict()
  .refine((row) => toMinute(row.startTime) < toMinute(row.endTime), {
    message: 'Giờ kết thúc phải sau giờ bắt đầu (khung giờ không vắt qua nửa đêm)',
    path: ['endTime'],
  });

/**
 * Thay cả bảng giá của chi nhánh. Việc kiểm tra phủ kín 00:00–24:00 từng ngày nằm ở price-table.coverage.ts
 * (service gọi), để thông báo lỗi là một câu tiếng Việt rõ ngày và giờ.
 */
export const replacePriceTableSchema = z
  .object({
    slots: z.array(priceTableRowSchema).min(1, 'Bảng giá cần ít nhất một khung giờ').max(50),
  })
  .strict();
export type ReplacePriceTableDto = z.infer<typeof replacePriceTableSchema>;
export type PriceTableRowDto = ReplacePriceTableDto['slots'][number];
