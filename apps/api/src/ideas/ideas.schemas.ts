import { z } from 'zod';
import { uuidSchema } from '../common/uuid-schema';

export const ideaStatusSchema = z.enum(['pending', 'reviewing', 'resolved', 'rejected']);
export type IdeaStatus = z.infer<typeof ideaStatusSchema>;

/** Giới hạn độ dài: tiêu đề theo cột varchar(200); nội dung đặt giới hạn ở API. */
export const TITLE_MAX = 200;
export const BODY_MAX = 5000;

const titleSchema = z
  .string()
  .trim()
  .min(1, 'Tiêu đề không được để trống')
  .max(TITLE_MAX, `Tiêu đề tối đa ${TITLE_MAX} ký tự`);

const bodySchema = z
  .string()
  .trim()
  .min(1, 'Nội dung không được để trống')
  .max(BODY_MAX, `Nội dung tối đa ${BODY_MAX} ký tự`);

const queryBooleanSchema = z
  .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
  .default(false);

/**
 * Lọc danh sách ý tưởng:
 * - `status`: lọc theo 1 trong 4 trạng thái.
 * - `branchId`: UUID chi nhánh, hoặc `'chain'` / `'null'` để lọc bài toàn chuỗi (`branch_id IS NULL`).
 * - `includeDeleted`: mặc định `false` (ẩn bài đã xóa mềm); khi `true`, RLS vẫn tự giới hạn chỉ người duyệt mới thấy bài đã xóa.
 */
export const listIdeasQuerySchema = z
  .object({
    status: ideaStatusSchema.optional(),
    branchId: z.union([uuidSchema, z.literal('chain'), z.literal('null')]).optional(),
    includeDeleted: queryBooleanSchema,
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
export type ListIdeasQuery = z.infer<typeof listIdeasQuerySchema>;

/** Tạo bài ý tưởng mới. `branchId` bỏ trống hoặc `null` = ý tưởng toàn chuỗi. */
export const createIdeaSchema = z
  .object({
    title: titleSchema,
    body: bodySchema,
    branchId: uuidSchema.nullable().optional().default(null),
  })
  .strict();
export type CreateIdeaDto = z.infer<typeof createIdeaSchema>;

/** Tác giả chỉnh sửa tiêu đề / nội dung khi bài còn `pending`. Không đổi được `branchId` hay `status`. */
export const updateIdeaSchema = z
  .object({
    title: titleSchema.optional(),
    body: bodySchema.optional(),
  })
  .strict()
  .refine((dto) => Object.keys(dto).length > 0, { message: 'Không có gì để cập nhật' });
export type UpdateIdeaDto = z.infer<typeof updateIdeaSchema>;

/** Người duyệt chuyển trạng thái bài ý tưởng sang 1 trong 4 trạng thái hợp lệ. */
export const updateIdeaStatusSchema = z
  .object({
    status: ideaStatusSchema,
  })
  .strict();
export type UpdateIdeaStatusDto = z.infer<typeof updateIdeaStatusSchema>;
