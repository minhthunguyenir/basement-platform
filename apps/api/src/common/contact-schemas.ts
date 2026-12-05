import { z } from 'zod';

/** Số điện thoại: 8–15 chữ số, có thể có dấu + đầu (cùng quy tắc với khách vãng lai ở phân hệ B). */
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9]{8,15}$/, 'Số điện thoại không hợp lệ');

/** Email, chuẩn hóa chữ thường (unique index và đăng nhập đều so sánh lower(email)). */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .pipe(z.email('Email không hợp lệ'));

export const fullNameSchema = z.string().trim().min(1, 'Nhập họ tên').max(200);
