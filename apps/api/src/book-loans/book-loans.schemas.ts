import { z } from 'zod';
import { uuidSchema } from '../common/uuid-schema';

/** Số sách chưa trả tối đa của một độc giả. */
export const MAX_ACTIVE_LOANS = 3;
/** Thời hạn mượn mặc định (ngày). */
export const DEFAULT_LOAN_DAYS = 7;
/** Mỗi lần gia hạn thêm (ngày). */
export const RENEW_DAYS = 7;
/** Tổng thời gian mượn tối đa tính từ loaned_at (schema không có cột đếm số lần gia hạn nên giới hạn theo tổng thời hạn: 1 hạn gốc + 3 lần gia hạn). */
export const MAX_TOTAL_LOAN_DAYS = DEFAULT_LOAN_DAYS + 3 * RENEW_DAYS;

/** Trạng thái lọc: `completed` = đã trả hoặc mất; `overdue` là trạng thái suy ra (loan_status = active và due_at < now). */
export const loanFilterStatusEnum = z.enum(['active', 'overdue', 'completed', 'returned', 'lost', 'cancelled']);

export const listBookLoansQuerySchema = z.object({
  branchId: uuidSchema.optional(),
  status: loanFilterStatusEnum.optional(),
  search: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListBookLoansQueryDto = z.infer<typeof listBookLoansQuerySchema>;

export const loanTypeEnum = z.enum(['take_home', 'in_place']);

export const activeSessionsQuerySchema = z.object({
  userId: uuidSchema,
  branchId: uuidSchema.optional(),
});

export const createBookLoanSchema = z
  .object({
    userId: uuidSchema.optional(),
    email: z.string().trim().email('Email thành viên không hợp lệ').optional(),
    bookCopyId: uuidSchema.optional(),
    barcode: z.string().trim().min(1).max(64).optional(),
    /** take_home = mang về (cọc + hạn theo ngày); in_place = đọc tại chỗ (gắn phiên ngồi, không cọc). */
    loanType: loanTypeEnum.default('take_home'),
    /** Chỉ dùng cho in_place: phiên ngồi cụ thể; bỏ trống = phiên đang mở của độc giả tại chi nhánh của bản sao. */
    seatSessionId: uuidSchema.optional(),
    /** take_home: mặc định +7 ngày. in_place: mặc định hết ngày hôm nay, không được vượt quá hết ngày. */
    dueAt: z.coerce.date().optional(),
    /** Tiền cọc (VND). take_home: bỏ trống = mức cọc mặc định của chi nhánh. in_place: luôn 0. */
    depositAmount: z.coerce.number().int().min(0).max(100_000_000).optional(),
  })
  .refine((v) => v.userId || v.email, { message: 'Cần chọn độc giả (userId hoặc email).', path: ['userId'] })
  .refine((v) => v.bookCopyId || v.barcode, { message: 'Cần nhập mã bản sao (bookCopyId hoặc barcode).', path: ['barcode'] });
export type CreateBookLoanDto = z.infer<typeof createBookLoanSchema>;

export const returnBookLoanSchema = z.object({
  /** returned = trả bình thường; lost = báo mất. */
  result: z.enum(['returned', 'lost']).default('returned'),
  /** Tình trạng bản sao khi nhận lại (schema chỉ có copy_status: available / damaged / lost). */
  condition: z.enum(['available', 'damaged']).default('available'),
  /** Ghi đè phí phạt (VND); bỏ trống = tự tính theo branches.late_fee_per_day. */
  lateFeeAmount: z.coerce.number().int().min(0).max(100_000_000).optional(),
});
export type ReturnBookLoanDto = z.infer<typeof returnBookLoanSchema>;

export const searchMembersQuerySchema = z.object({
  search: z.string().trim().min(1).max(100),
});

export const availableCopiesQuerySchema = z
  .object({
    /** Từ khóa tìm theo mã vạch, tên sách hoặc tác giả (không phân biệt hoa thường). `q` là bí danh của `search`. */
    q: z.string().trim().max(100).optional(),
    search: z.string().trim().max(100).optional(),
    branchId: uuidSchema.optional(),
    limit: z.coerce.number().int().min(1).max(30).default(20),
  })
  .transform(({ q, search, ...rest }) => ({ ...rest, search: q || search || undefined }));

export const loanStatsQuerySchema = z.object({
  branchId: uuidSchema.optional(),
});
