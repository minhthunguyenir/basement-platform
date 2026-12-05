import type { ThrottlerModuleOptions } from '@nestjs/throttler';

/** Số lần thử đăng nhập tối đa cho mỗi tài khoản trong một cửa sổ thời gian. */
export const LOGIN_ATTEMPT_LIMIT = 5;
export const LOGIN_ATTEMPT_WINDOW_MS = 60_000;

/** Số lần thử đổi mật khẩu (nhập mật khẩu hiện tại) tối đa cho mỗi người dùng trong một cửa sổ thời gian. */
export const PASSWORD_CHANGE_LIMIT = 5;
export const PASSWORD_CHANGE_WINDOW_MS = 60_000;

/** Tên các bộ đếm. Route chỉ dùng một bộ đếm thì bỏ qua bộ còn lại bằng @SkipThrottle({ <tên>: true }). */
export const LOGIN_THROTTLER = 'login';
export const PASSWORD_THROTTLER = 'password';

/**
 * Đếm theo chuỗi đăng nhập (email/SĐT, không phân biệt hoa thường), không theo IP: API chạy sau
 * load balancer của Render, mà tài liệu Render không nói IP thật nằm ở header nào. Đếm theo IP khi
 * cấu hình proxy sai thì mọi người dùng chung một bộ đếm, hoặc kẻ tấn công giả header để né.
 * Body không có chuỗi đăng nhập hợp lệ thì dùng chung một bộ đếm (request đó sẽ bị Zod trả 400).
 */
export function loginTracker(req: Record<string, unknown>): string {
  const body = req.body as { login?: unknown } | undefined;
  const login = typeof body?.login === 'string' ? body.login.trim().toLowerCase() : '';
  return `login:${login}`;
}

/**
 * Đổi mật khẩu: đếm theo người dùng đã đăng nhập (guard đăng nhập toàn cục chạy trước, gắn `req.user`).
 * Chặn việc dùng một token bị lộ để dò mật khẩu hiện tại.
 */
export function passwordChangeTracker(req: Record<string, unknown>): string {
  const user = req.user as { id?: unknown } | null | undefined;
  return `password:${typeof user?.id === 'string' ? user.id : ''}`;
}

/** Bộ đếm lưu trong bộ nhớ của tiến trình: đủ cho một instance; khởi động lại thì đếm lại từ đầu. */
export const authThrottlerOptions: ThrottlerModuleOptions = {
  throttlers: [
    { name: LOGIN_THROTTLER, limit: LOGIN_ATTEMPT_LIMIT, ttl: LOGIN_ATTEMPT_WINDOW_MS, getTracker: loginTracker },
    {
      name: PASSWORD_THROTTLER,
      limit: PASSWORD_CHANGE_LIMIT,
      ttl: PASSWORD_CHANGE_WINDOW_MS,
      getTracker: passwordChangeTracker,
    },
  ],
  errorMessage: (_context, detail) =>
    detail.tracker.startsWith('password:')
      ? 'Thử đổi mật khẩu quá nhiều lần, vui lòng thử lại sau 1 phút'
      : 'Thử đăng nhập quá nhiều lần, vui lòng thử lại sau 1 phút',
};
