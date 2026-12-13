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

/** Phân trang chung cho danh sách khách và lịch sử của một khách. */
const pageFields = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
};

/**
 * Danh sách khách hàng (khách vãng lai + người có vai trò customer).
 * - `q`: tìm gần đúng theo tên, SĐT, email hoặc mã thành viên.
 * - `type`: member = có tài khoản, guest = khách vãng lai.
 * - `membership`: active = có gói còn hiệu lực hôm nay, none = không có.
 * - `status`: active = đang hoạt động (mặc định), locked = đã khóa.
 */
export const listCustomersQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    type: z.enum(['member', 'guest']).optional(),
    membership: z.enum(['active', 'none']).optional(),
    status: z.enum(['active', 'locked']).default('active'),
    ...pageFields,
  })
  .strict();
export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;

/** Lịch sử phiên ngồi hoặc hóa đơn của một khách; `branchId` để lọc theo chi nhánh đang xem trên giao diện. */
export const customerHistoryQuerySchema = z
  .object({
    branchId: uuidSchema.optional(),
    ...pageFields,
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
export type CustomerHistoryQuery = z.infer<typeof customerHistoryQuerySchema>;

export const customerInvoicesQuerySchema = customerHistoryQuerySchema.extend({
  status: z.enum(['unpaid', 'paid', 'cancelled']).optional(),
});
export type CustomerInvoicesQuery = z.infer<typeof customerInvoicesQuerySchema>;

/**
 * Sửa thông tin khách. Khách vãng lai: nhân viên sửa được; tài khoản khách: chỉ chủ chuỗi.
 * null = xóa SĐT/email. Tài khoản phải còn SĐT hoặc email; khách vãng lai phải còn họ tên hoặc SĐT.
 */
export const updateCustomerSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    phone: phoneSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Cần ít nhất một trường để sửa',
  });
export type UpdateCustomerDto = z.infer<typeof updateCustomerSchema>;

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
