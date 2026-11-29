import { randomInt } from 'node:crypto';

/** Bỏ các ký tự dễ nhầm khi đọc: 0/O, 1/I/L. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const LENGTH = 8;

/**
 * Mã thành viên cho khách vãng lai do nhân viên tạo tại quầy: `VL-` + 8 ký tự ngẫu nhiên
 * (31^8 ≈ 8,5·10^11 khả năng). Trùng mã thì unique index uq_users_member_code chặn.
 */
export function generateGuestMemberCode(): string {
  let code = 'VL-';
  for (let i = 0; i < LENGTH; i++) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}
