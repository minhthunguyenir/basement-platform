import { z } from 'zod';
import { paymentMethodSchema } from '../billing/invoices.schemas';

/** Bán gói tại quầy: thu tiền ngay (một bước), gói bắt đầu hôm nay. */
export const sellMembershipSchema = z
  .object({
    customerId: z.guid('Id khách không hợp lệ'),
    planId: z.guid('Id gói không hợp lệ'),
    method: paymentMethodSchema,
  })
  .strict();
export type SellMembershipDto = z.infer<typeof sellMembershipSchema>;
