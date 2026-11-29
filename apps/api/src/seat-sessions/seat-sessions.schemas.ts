import { z } from 'zod';

export const seatingTypeSchema = z.enum(['laptop', 'no_laptop']);

/** Mọi id trong repo là uuid dạng 8-4-4-4-12; id seed sinh bằng md5 nên không đúng chuẩn RFC. */
export const idSchema = z.guid('Id không hợp lệ');

const memberCodeSchema = z.string().trim().min(1, 'Mã thành viên không được để trống').max(32);
const reasonSchema = z.string().trim().min(1, 'Phải nhập lý do').max(500);

export const guestSchema = z
  .object({
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{8,15}$/, 'Số điện thoại không hợp lệ')
      .optional(),
    fullName: z.string().trim().min(1).max(200).optional(),
  })
  .strict()
  .refine((guest) => guest.phone !== undefined || guest.fullName !== undefined, {
    message: 'Khách vãng lai cần số điện thoại hoặc họ tên',
  });

/** Check-in: quét mã thành viên của khách, HOẶC nhập thông tin khách vãng lai. */
export const checkInSchema = z
  .object({
    seatingType: seatingTypeSchema,
    memberCode: memberCodeSchema.optional(),
    guest: guestSchema.optional(),
  })
  .strict()
  .refine((body) => (body.memberCode === undefined) !== (body.guest === undefined), {
    message: 'Cần đúng một trong hai: memberCode hoặc guest',
  });
export type CheckInDto = z.infer<typeof checkInSchema>;
export type GuestDto = z.infer<typeof guestSchema>;

/** Đóng phiên khách quên check-out. */
export const manualCloseSchema = z
  .object({
    reason: reasonSchema,
    /** Giờ rời ước tính; bỏ trống = bây giờ. */
    endedAt: z.iso.datetime({ offset: true, message: 'endedAt phải là thời điểm ISO 8601' }).optional(),
  })
  .strict();
export type ManualCloseDto = z.infer<typeof manualCloseSchema>;

/** Hủy phiên mở nhầm. */
export const voidSchema = z.object({ reason: reasonSchema }).strict();
export type VoidDto = z.infer<typeof voidSchema>;

export const activeSessionsQuerySchema = z.object({ memberCode: memberCodeSchema.optional() }).strict();
export type ActiveSessionsQuery = z.infer<typeof activeSessionsQuerySchema>;
