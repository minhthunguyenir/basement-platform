import { timingSafeEqual } from 'node:crypto';
import { isUuid } from '../common/uuid';

export interface VietQrBankConfig {
  bankId: string;
  accountNo: string;
  accountName: string;
  template: string;
}

const DEFAULT_BANK_ID = '970422';
const DEFAULT_ACCOUNT_NO = '0000000000';
const DEFAULT_ACCOUNT_NAME = 'BASEMENT STUDY CAFE';
const DEFAULT_TEMPLATE = 'compact2';
const DEFAULT_WEBHOOK_SECRET = 'dev-vietqr-webhook-secret';
/** Owner mặc định trong seed.sql cho ngữ cảnh RLS khi webhook chạy ở môi trường dev/staging. */
const DEFAULT_WEBHOOK_ACTOR_ID = '00000000-0000-4000-c000-000000000001';

function envOrFallback(key: string, fallback: string): string {
  const value = process.env[key]?.trim();
  return value && value.length > 0 ? value : fallback;
}

/**
 * Cấu hình VietQR: ưu tiên thông tin tài khoản lưu trên bảng `organizations` (nếu có đủ 3 trường),
 * sau đó lấy từ biến môi trường, cuối cùng dùng giá trị fallback an toàn cho dev/staging.
 */
export function resolveVietQrConfig(org?: {
  bank_bin: string | null;
  bank_account_number: string | null;
  bank_account_name: string | null;
}): VietQrBankConfig {
  const hasOrgBank = Boolean(org?.bank_bin && org.bank_account_number && org.bank_account_name);
  return {
    bankId: hasOrgBank ? org!.bank_bin! : envOrFallback('VIETQR_BANK_ID', DEFAULT_BANK_ID),
    accountNo: hasOrgBank ? org!.bank_account_number! : envOrFallback('VIETQR_ACCOUNT_NO', DEFAULT_ACCOUNT_NO),
    accountName: hasOrgBank ? org!.bank_account_name! : envOrFallback('VIETQR_ACCOUNT_NAME', DEFAULT_ACCOUNT_NAME),
    template: envOrFallback('VIETQR_TEMPLATE', DEFAULT_TEMPLATE),
  };
}

/** Tạo URL ảnh VietQR chuẩn theo đặc tả img.vietqr.io. */
export function buildVietQrUrl(config: VietQrBankConfig, amount: number, transferContent: string): string {
  const bankId = encodeURIComponent(config.bankId);
  const accountNo = encodeURIComponent(config.accountNo);
  const template = encodeURIComponent(config.template);
  return (
    `https://img.vietqr.io/image/${bankId}-${accountNo}-${template}.png` +
    `?amount=${amount}&addInfo=${encodeURIComponent(transferContent)}&accountName=${encodeURIComponent(config.accountName)}`
  );
}

/** Secret xác thực webhook biến động số dư VietQR. */
export function getVietQrWebhookSecret(): string {
  return envOrFallback('VIETQR_WEBHOOK_SECRET', DEFAULT_WEBHOOK_SECRET);
}

/** So sánh secret theo thời gian hằng để tránh timing attack. */
export function verifyVietQrWebhookSecret(provided: string | undefined): boolean {
  if (!provided) {
    return false;
  }
  const expected = getVietQrWebhookSecret();
  const a = Buffer.from(provided.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/** Actor UUID dùng cho ngữ cảnh RLS và `confirmed_by` khi webhook tự động đối soát. */
export function getVietQrWebhookActorId(): string {
  const raw = envOrFallback('VIETQR_WEBHOOK_ACTOR_ID', DEFAULT_WEBHOOK_ACTOR_ID);
  if (!isUuid(raw)) {
    throw new Error('VIETQR_WEBHOOK_ACTOR_ID phải là UUID hợp lệ');
  }
  return raw;
}
