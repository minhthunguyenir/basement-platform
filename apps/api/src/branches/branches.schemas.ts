import { z } from 'zod';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Giờ đóng cửa được thêm 24:00 (hết ngày). */
const CLOSE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

/**
 * Giờ mở cửa, lưu ở branches.opening_hours (jsonb) dạng `{ "open": "07:00", "close": "23:00" }`.
 * Mở 24/24 lưu là `{ "open": "00:00", "close": "24:00" }`. Chỉ để hiển thị: check-in không chặn ngoài giờ.
 */
export const openingHoursSchema = z
  .object({
    open: z.string().regex(HHMM, 'Giờ mở cửa dạng HH:MM'),
    close: z.string().regex(CLOSE, 'Giờ đóng cửa dạng HH:MM'),
  })
  .strict()
  .refine((h) => h.open !== h.close, { message: 'Giờ mở và giờ đóng cửa phải khác nhau' });

/** Tiền VND (cột bigint): số nguyên không âm, giới hạn để không mất chính xác khi qua JSON. */
const moneySchema = z.number().int('Số tiền phải là số nguyên').min(0, 'Số tiền không được âm').max(1_000_000_000);

const branchFields = {
  name: z.string().trim().min(1, 'Nhập tên chi nhánh').max(200),
  address: z.string().trim().max(500).nullable(),
  /** Chỗ trống = sức chứa − số phiên đang mở (không quản lý từng ghế). */
  capacity: z.number().int('Sức chứa phải là số nguyên').min(1, 'Sức chứa phải lớn hơn 0').max(10_000),
  openingHours: openingHoursSchema.nullable(),
  lateFeePerDay: moneySchema,
  defaultDepositAmount: moneySchema,
};

/**
 * Thêm chi nhánh. `code` (vd. `HCM`) nằm trong đường dẫn `?branch=` nên không đổi được sau khi tạo.
 * Múi giờ giữ mặc định Asia/Ho_Chi_Minh (hệ thống dùng giờ máy chủ).
 */
export const createBranchSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,20}$/, 'Mã chi nhánh gồm 2–20 chữ cái hoặc chữ số, không dấu, không khoảng trắng'),
    name: branchFields.name,
    address: branchFields.address.optional(),
    capacity: branchFields.capacity,
    openingHours: branchFields.openingHours.optional(),
    lateFeePerDay: branchFields.lateFeePerDay.optional(),
    defaultDepositAmount: branchFields.defaultDepositAmount.optional(),
  })
  .strict();
export type CreateBranchDto = z.infer<typeof createBranchSchema>;

/** Sửa chi nhánh: gửi trường nào sửa trường đó; không sửa `code`. */
export const updateBranchSchema = z
  .object({
    name: branchFields.name.optional(),
    address: branchFields.address.optional(),
    capacity: branchFields.capacity.optional(),
    openingHours: branchFields.openingHours.optional(),
    lateFeePerDay: branchFields.lateFeePerDay.optional(),
    defaultDepositAmount: branchFields.defaultDepositAmount.optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Cần ít nhất một trường để sửa',
  });
export type UpdateBranchDto = z.infer<typeof updateBranchSchema>;
