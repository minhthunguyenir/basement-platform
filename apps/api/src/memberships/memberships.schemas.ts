import { z } from 'zod';
import { INVOICE_CODE_PATTERN } from '../billing/invoice-code';
import { paymentMethodSchema } from '../billing/invoices.schemas';

/** Khách và gói muốn bán (dùng cho cả tạo mã VietQR trước khi bán). */
export const membershipQuoteSchema = z
  .object({
    customerId: z.guid('Id khách không hợp lệ'),
    planId: z.guid('Id gói không hợp lệ'),
  })
  .strict();
export type MembershipQuoteDto = z.infer<typeof membershipQuoteSchema>;

/**
 * Bán gói tại quầy: thu tiền ngay (một bước), gói bắt đầu hôm nay. Chuyển khoản: gửi lại `invoiceCode` đã cấp
 * khi tạo mã VietQR, để hóa đơn mang đúng mã mà nội dung chuyển khoản khách đã ghi.
 */
export const sellMembershipSchema = membershipQuoteSchema
  .extend({
    method: paymentMethodSchema,
    invoiceCode: z.string().regex(INVOICE_CODE_PATTERN, 'Mã hóa đơn không hợp lệ').optional(),
  })
  .strict()
  .refine((dto) => dto.invoiceCode === undefined || dto.method === 'bank_transfer', {
    message: 'Chỉ gửi mã hóa đơn của mã VietQR khi thu bằng chuyển khoản',
    path: ['invoiceCode'],
  });
export type SellMembershipDto = z.infer<typeof sellMembershipSchema>;
