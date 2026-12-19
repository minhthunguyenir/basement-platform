import { z } from 'zod';
import { uuidSchema } from '../common/uuid-schema';

export const audienceSchema = z.enum(['customers', 'staff', 'all']);
export type Audience = z.infer<typeof audienceSchema>;

/** Giới hạn độ dài: tiêu đề theo cột varchar(200); nội dung đặt giới hạn ở API cho vừa một màn hình đọc. */
export const TITLE_MAX = 200;
export const BODY_MAX = 5000;

const titleSchema = z.string().trim().min(1, 'Tiêu đề không được để trống').max(TITLE_MAX, `Tiêu đề tối đa ${TITLE_MAX} ký tự`);
const bodySchema = z.string().trim().min(1, 'Nội dung không được để trống').max(BODY_MAX, `Nội dung tối đa ${BODY_MAX} ký tự`);
const instantSchema = (field: string) =>
  z.iso.datetime({ offset: true, message: `${field} phải là thời điểm ISO 8601` }).transform((value) => new Date(value));

/**
 * Soạn thông báo.
 * - `branchId`: null = toàn chuỗi (chỉ vai trò toàn chuỗi); khóa sau khi tạo.
 * - `publishAt`: bỏ trống = đăng ngay; thời điểm sau này = lên lịch.
 * - `expiresAt`: bỏ trống/null = không hết hạn; phải sau `publishAt`.
 */
export const createAnnouncementSchema = z
  .object({
    title: titleSchema,
    body: bodySchema,
    audience: audienceSchema,
    branchId: uuidSchema.nullable(),
    publishAt: instantSchema('publishAt').optional(),
    expiresAt: instantSchema('expiresAt').nullable().optional(),
    isPinned: z.boolean().default(false),
  })
  .strict()
  .refine((dto) => !dto.publishAt || !dto.expiresAt || dto.expiresAt > dto.publishAt, {
    message: 'Thời điểm hết hạn phải sau thời điểm đăng',
    path: ['expiresAt'],
  });
export type CreateAnnouncementDto = z.infer<typeof createAnnouncementSchema>;

/** Sửa thông báo: chỉ gửi trường muốn đổi. Không đổi được phạm vi (chi nhánh/toàn chuỗi). */
export const updateAnnouncementSchema = z
  .object({
    title: titleSchema.optional(),
    body: bodySchema.optional(),
    audience: audienceSchema.optional(),
    publishAt: instantSchema('publishAt').optional(),
    expiresAt: instantSchema('expiresAt').nullable().optional(),
    isPinned: z.boolean().optional(),
  })
  .strict()
  .refine((dto) => Object.keys(dto).length > 0, { message: 'Không có gì để cập nhật' })
  .refine((dto) => !dto.publishAt || !dto.expiresAt || dto.expiresAt > dto.publishAt, {
    message: 'Thời điểm hết hạn phải sau thời điểm đăng',
    path: ['expiresAt'],
  });
export type UpdateAnnouncementDto = z.infer<typeof updateAnnouncementSchema>;

const pageFields = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
};

/**
 * Bảng tin của người đang đăng nhập. `branchId`: chỉ lấy thông báo áp dụng cho chi nhánh đó (bài của chi nhánh
 * đó + bài toàn chuỗi). Chỉ để lọc giao diện; quyền xem do RLS quyết định.
 */
export const feedQuerySchema = z
  .object({
    branchId: uuidSchema.optional(),
    ...pageFields,
  })
  .strict();
export type FeedQuery = z.infer<typeof feedQuerySchema>;

export const announcementStatusSchema = z.enum(['active', 'scheduled', 'expired', 'deleted']);
export type AnnouncementStatus = z.infer<typeof announcementStatusSchema>;

/** Danh sách cho người soạn, theo trạng thái: đang hiển thị, đã lên lịch, hết hạn, đã xóa. */
export const manageQuerySchema = z
  .object({
    status: announcementStatusSchema.default('active'),
    ...pageFields,
  })
  .strict();
export type ManageQuery = z.infer<typeof manageQuerySchema>;
