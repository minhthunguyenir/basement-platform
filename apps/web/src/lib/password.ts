/** Chữ thường và số, bỏ ký tự dễ nhầm khi đọc/gõ: 0/o, 1/l/i. */
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

/**
 * Gợi ý mật khẩu ban đầu: 10 ký tự ngẫu nhiên dạng `abcde-fghij` (31^10 ≈ 8·10^14 khả năng), dễ đọc cho khách.
 * Nhân viên được sửa lại trước khi lưu (tối thiểu 8 ký tự). Sinh bằng crypto của trình duyệt, không gửi đi đâu
 * ngoài lúc tạo tài khoản.
 */
export function suggestPassword(): string {
  const bytes = new Uint32Array(10);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (n) => ALPHABET[n % ALPHABET.length]);
  return `${chars.slice(0, 5).join("")}-${chars.slice(5).join("")}`;
}

export const MIN_PASSWORD_LENGTH = 8;
