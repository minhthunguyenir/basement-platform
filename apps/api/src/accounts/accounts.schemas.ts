import { z } from 'zod';
import { newPasswordSchema } from '../auth/password.service';
import { emailSchema, fullNameSchema, phoneSchema } from '../common/contact-schemas';
import { uuidSchema } from '../common/uuid-schema';

/** Tìm khách tại quầy: khớp CHÍNH XÁC số điện thoại hoặc mã thành viên (không tìm gần đúng). */
export const customerLookupQuerySchema = z
  .object({
    phone: phoneSchema.optional(),
    memberCode: z.string().trim().toUpperCase().min(1).max(32).optional(),
  })
  .strict()
  .refine((q) => (q.phone === undefined) !== (q.memberCode === undefined), {
    message: 'Cần đúng một trong hai: phone hoặc memberCode',
  });
export type CustomerLookupQuery = z.infer<typeof customerLookupQuerySchema>;

/** Nhân viên tạo tài khoản khách tại quầy (hoặc nâng khách vãng lai cùng số điện thoại). */
export const registerCustomerSchema = z
  .object({
    fullName: fullNameSchema,
    phone: phoneSchema,
    email: emailSchema.optional(),
    /** Mật khẩu ban đầu: giao diện gợi ý một chuỗi ngẫu nhiên, nhân viên được sửa. */
    password: newPasswordSchema,
  })
  .strict();
export type RegisterCustomerDto = z.infer<typeof registerCustomerSchema>;

/** Vai trò cấp được qua API. Không cấp `owner` (chỉ có từ seed) và `customer` (cấp khi tạo tài khoản khách). */
export const grantableRoleSchema = z.enum(['staff', 'branch_manager']);
export type GrantableRole = z.infer<typeof grantableRoleSchema>;

export const createStaffAccountSchema = z
  .object({
    fullName: fullNameSchema,
    phone: phoneSchema.optional(),
    email: emailSchema.optional(),
    password: newPasswordSchema,
    role: grantableRoleSchema.default('staff'),
  })
  .strict()
  .refine((body) => body.phone !== undefined || body.email !== undefined, {
    message: 'Cần số điện thoại hoặc email để đăng nhập',
  });
export type CreateStaffAccountDto = z.infer<typeof createStaffAccountSchema>;

export const grantRoleSchema = z.object({ userId: uuidSchema, role: grantableRoleSchema }).strict();
export type GrantRoleDto = z.infer<typeof grantRoleSchema>;

/**
 * Danh sách tài khoản:
 * - không có `q`: tài khoản có vai trò nhân viên/quản lý/chủ (lọc theo `branchId` nếu có);
 * - có `q`: tìm mọi tài khoản (không gồm khách vãng lai) theo tên, SĐT, email hoặc mã thành viên.
 */
export const listAccountsQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    branchId: uuidSchema.optional(),
  })
  .strict();
export type ListAccountsQuery = z.infer<typeof listAccountsQuerySchema>;

/** Chủ chuỗi sửa thông tin tài khoản; null = xóa SĐT/email (phải còn ít nhất một trong hai). */
export const updateAccountSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    phone: phoneSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Cần ít nhất một trường để sửa',
  });
export type UpdateAccountDto = z.infer<typeof updateAccountSchema>;

export const resetPasswordSchema = z.object({ password: newPasswordSchema }).strict();
export type ResetPasswordDto = z.infer<typeof resetPasswordSchema>;
