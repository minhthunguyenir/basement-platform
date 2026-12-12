import { randomInt } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { buildVietQrUrl, resolveVietQrConfig } from '../pos/vietqr.config';
import { transferReferenceOf } from './invoice-code';

type Tx = Prisma.TransactionClient;

/** Thông tin hiển thị mã VietQR cho khách quét (ảnh QR do img.vietqr.io sinh theo URL). */
export interface VietQrView {
  qrUrl: string;
  bankId: string;
  accountNo: string;
  accountName: string;
  /** VND */
  amount: number;
  /** Nội dung chuyển khoản khách phải giữ nguyên. */
  transferContent: string;
}

/**
 * Tạo mã VietQR theo tài khoản nhận tiền của tổ chức. Dùng lại cấu hình và cách dựng URL của phân hệ D
 * (pos/vietqr.config.ts): ưu tiên cột bank_* của organizations, rồi biến môi trường VIETQR_*.
 */
export async function buildVietQr(
  tx: Tx,
  organizationId: string,
  amount: bigint,
  transferContent: string,
): Promise<VietQrView> {
  const org = await tx.organizations.findFirst({
    where: { id: organizationId },
    select: { bank_bin: true, bank_account_number: true, bank_account_name: true },
  });
  const config = resolveVietQrConfig(org ?? undefined);
  const value = Number(amount);
  return {
    qrUrl: buildVietQrUrl(config, value, transferContent),
    bankId: config.bankId,
    accountNo: config.accountNo,
    accountName: config.accountName,
    amount: value,
    transferContent,
  };
}

const SUFFIX_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * Nội dung chuyển khoản cho một payment mới: mã hóa đơn bỏ dấu gạch; nếu đã có payment dùng nội dung đó
 * (uq_payments_reference, vd. lần chuyển khoản trước đã bị hủy) thì thêm hậu tố ngẫu nhiên, giống phân hệ D.
 */
export async function allocateTransferReference(tx: Tx, invoiceCode: string): Promise<string> {
  const base = transferReferenceOf(invoiceCode);
  const taken = await tx.payments.findFirst({ where: { transfer_reference: base }, select: { id: true } });
  if (!taken) {
    return base;
  }
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += SUFFIX_ALPHABET[randomInt(SUFFIX_ALPHABET.length)];
  }
  return `${base}-${suffix}`.slice(0, 30);
}
