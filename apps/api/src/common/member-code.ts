import { randomInt } from 'node:crypto';

/** Bỏ các ký tự dễ nhầm khi đọc: 0/O, 1/I/L. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const LENGTH = 8;

/**
 * Mã thành viên (in thành QR) cho mọi người dùng mới: khách vãng lai, tài khoản khách, tài khoản nhân viên.
 * Dạng `BSM-` + 8 ký tự ngẫu nhiên (31^8 ≈ 8,5·10^11 khả năng). Trùng mã thì unique index
 * uq_users_member_code chặn.
 *
 * Tiền tố không cho biết loại tài khoản: khách vãng lai được nâng thành tài khoản vẫn giữ mã cũ
 * (app.register_customer() không đổi member_code). Mã `VL-…` tạo trước đây vẫn dùng bình thường.
 */
export function generateMemberCode(): string {
  let code = 'BSM-';
  for (let i = 0; i < LENGTH; i++) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}
