import { randomInt } from 'node:crypto';
import { localDate } from '../pricing/pricing.engine';

/** Bỏ các ký tự dễ nhầm khi đọc: 0/O, 1/I/L (giống mã thành viên). */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const RANDOM_LENGTH = 6;

/**
 * Mã hóa đơn `HD-YYMMDD-XXXXXX`: ngày lập theo giờ Việt Nam + 6 ký tự ngẫu nhiên
 * (31^6 ≈ 8,9·10^8 khả năng mỗi ngày). Không dùng bộ đếm nên không cần khóa; trùng mã thì
 * unique index uq_invoices_code chặn và giao dịch lỗi, nhân viên bấm lại.
 */
export function generateInvoiceCode(at: Date): string {
  const yymmdd = localDate(at).slice(2).replaceAll('-', '');
  let suffix = '';
  for (let i = 0; i < RANDOM_LENGTH; i++) {
    suffix += ALPHABET[randomInt(ALPHABET.length)];
  }
  return `HD-${yymmdd}-${suffix}`;
}

/** Nội dung chuyển khoản của hóa đơn (payments.transfer_reference): mã hóa đơn bỏ dấu gạch. */
export function transferReferenceOf(invoiceCode: string): string {
  return invoiceCode.replaceAll('-', '');
}

/** Dạng mã hóa đơn do generateInvoiceCode sinh ra (dùng khi quầy gửi lại mã đã cấp cho QR). */
export const INVOICE_CODE_PATTERN = /^HD-\d{6}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;
