import { z } from 'zod';
import { uuidSchema } from '../common/uuid-schema';

export const productCategorySchema = z.enum(['drink', 'food']);
export type ProductCategory = z.infer<typeof productCategorySchema>;

/** Chuyển query param boolean (`'true'`/`'false'` hoặc boolean) sang boolean. */
const optionalQueryBooleanSchema = z.preprocess((value) => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }
    if (normalized === 'false' || normalized === '0') {
      return false;
    }
  }
  return value;
}, z.boolean().optional());

export const lookupPosCustomerQuerySchema = z
  .object({
    phone: z
      .string()
      .trim()
      .transform((value) => value.replace(/[\s.]/g, ''))
      .refine((value) => /^\+?[0-9]{8,15}$/.test(value), {
        message: 'Số điện thoại không hợp lệ (cần từ 8 đến 15 chữ số).',
      }),
  })
  .strict();
export type LookupPosCustomerQuery = z.infer<typeof lookupPosCustomerQuerySchema>;

export const listProductsQuerySchema = z
  .object({
    branchId: uuidSchema,
    search: z.string().trim().max(200).optional(),
    category: productCategorySchema.optional(),
    isAvailable: optionalQueryBooleanSchema,
    isActive: optionalQueryBooleanSchema,
  })
  .strict();
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

export const createProductSchema = z
  .object({
    name: z.string().trim().min(1, 'Tên sản phẩm không được để trống').max(200),
    category: productCategorySchema,
    defaultPrice: z.coerce.number().int('Giá mặc định phải là số nguyên').min(0, 'Giá mặc định không được âm'),
    branchId: uuidSchema.optional(),
    price: z.coerce.number().int('Giá tại chi nhánh phải là số nguyên').min(0, 'Giá tại chi nhánh không được âm').nullable().optional(),
    isAvailable: z.boolean().optional(),
  })
  .strict()
  .refine((body) => (body.price === undefined && body.isAvailable === undefined) || body.branchId !== undefined, {
    message: 'Cần truyền branchId khi thiết lập giá riêng hoặc trạng thái phục vụ chi nhánh',
  });
export type CreateProductDto = z.infer<typeof createProductSchema>;

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(1, 'Tên sản phẩm không được để trống').max(200).optional(),
    category: productCategorySchema.optional(),
    defaultPrice: z.coerce.number().int('Giá mặc định phải là số nguyên').min(0, 'Giá mặc định không được âm').optional(),
    isAvailable: z.boolean().optional(),
    isActive: z.boolean().optional(),
    branchId: uuidSchema.optional(),
    price: z.coerce.number().int('Giá tại chi nhánh phải là số nguyên').min(0, 'Giá tại chi nhánh không được âm').nullable().optional(),
  })
  .strict()
  .refine(
    (body) =>
      body.name !== undefined ||
      body.category !== undefined ||
      body.defaultPrice !== undefined ||
      body.isAvailable !== undefined ||
      body.isActive !== undefined ||
      body.price !== undefined,
    { message: 'Cần truyền ít nhất một trường để cập nhật' },
  )
  .refine((body) => body.price === undefined || body.branchId !== undefined, {
    message: 'Cần truyền branchId khi cập nhật giá riêng tại chi nhánh',
  });
export type UpdateProductDto = z.infer<typeof updateProductSchema>;

export const posOrderStatusFilterSchema = z.enum(['pending', 'paid', 'cancelled', 'open', 'confirmed']);
export type PosOrderStatusFilter = z.infer<typeof posOrderStatusFilterSchema>;

export const listOrdersQuerySchema = z
  .object({
    branchId: uuidSchema,
    status: posOrderStatusFilterSchema.optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày lọc phải theo định dạng YYYY-MM-DD')
      .optional(),
    from: z.iso.datetime({ offset: true, message: 'from phải là thời điểm ISO 8601' }).optional(),
    to: z.iso.datetime({ offset: true, message: 'to phải là thời điểm ISO 8601' }).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export const createOrderItemSchema = z
  .object({
    productId: uuidSchema,
    quantity: z.coerce.number().int('Số lượng phải là số nguyên').min(1, 'Số lượng tối thiểu là 1').max(1000),
  })
  .strict();

export const createOrderSchema = z
  .object({
    branchId: uuidSchema,
    seatSessionId: uuidSchema.optional(),
    customerId: uuidSchema.optional(),
    items: z.array(createOrderItemSchema).min(1, 'Đơn hàng phải có ít nhất 1 sản phẩm').max(100),
  })
  .strict();
export type CreateOrderDto = z.infer<typeof createOrderSchema>;

export const cancelOrderSchema = z
  .object({
    reason: z.string().trim().min(1, 'Lý do hủy không được để trống').max(500).optional(),
  })
  .strict()
  .optional()
  .default({});
export type CancelOrderDto = z.infer<typeof cancelOrderSchema>;

export const payOrderMethodSchema = z.enum(['cash', 'vietqr', 'bank_transfer']);
export const payOrderSchema = z
  .object({
    method: payOrderMethodSchema,
  })
  .strict();
export type PayOrderDto = z.infer<typeof payOrderSchema>;

/**
 * Payload webhook biến động số dư VietQR (tương thích nhiều nhà cung cấp như SePay/Casso/tùy chỉnh).
 * Hỗ trợ các tên trường phổ biến: `transferContent` | `content` | `description`, và `amount` | `transferAmount`.
 */
export const vietqrWebhookSchema = z
  .object({
    transferContent: z.string().trim().min(1).max(500).optional(),
    content: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().min(1).max(500).optional(),
    amount: z.coerce.number().positive('Số tiền phải lớn hơn 0').optional(),
    transferAmount: z.coerce.number().positive('Số tiền phải lớn hơn 0').optional(),
    transactionId: z.string().trim().max(120).optional(),
    referenceCode: z.string().trim().max(120).optional(),
    accountNumber: z.string().trim().max(50).optional(),
  })
  .refine(
    (body) => body.transferContent !== undefined || body.content !== undefined || body.description !== undefined,
    { message: 'Thiếu nội dung chuyển khoản (transferContent / content / description)' },
  )
  .refine((body) => body.amount !== undefined || body.transferAmount !== undefined, {
    message: 'Thiếu số tiền giao dịch (amount / transferAmount)',
  });
export type VietQrWebhookDto = z.infer<typeof vietqrWebhookSchema>;
