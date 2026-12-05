import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { z } from 'zod';
import { ConcurrencyLimit } from '../common/concurrency-limit';

/**
 * Mỗi lần băm hoặc kiểm tra scrypt (logN 17) dùng ~128 MiB. Render Free chỉ có 512 MB, nên toàn tiến trình
 * chỉ cho 2 lần chạy cùng lúc (~256 MiB); các lần khác xếp hàng chờ thay vì làm tiến trình hết bộ nhớ.
 */
export const MAX_CONCURRENT_PASSWORD_WORK = 2;

/** Hash do PasswordHasher tạo ra; giá trị khác (vd. placeholder của seed) coi như chưa có mật khẩu. */
export const SCRYPT_HASH_PREFIX = '$scrypt$';

export const MIN_PASSWORD_LENGTH = 8;

/** Mật khẩu mới (tạo tài khoản, đặt lại, tự đổi): 8–128 ký tự. Không trim: khoảng trắng là một phần mật khẩu. */
export const newPasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự`)
  .max(128, 'Mật khẩu dài tối đa 128 ký tự');

/**
 * Băm và kiểm tra mật khẩu, dùng CHUNG một hàng đợi cho đăng nhập, tạo tài khoản, đặt lại và đổi mật khẩu.
 * Nếu mỗi chỗ có hàng đợi riêng thì tổng số lần scrypt chạy cùng lúc vượt giới hạn RAM.
 * Provider này là singleton trong AuthModule; module khác lấy qua export, không tự `new`.
 */
@Injectable()
export class PasswordService {
  private readonly limit = new ConcurrencyLimit(MAX_CONCURRENT_PASSWORD_WORK);

  constructor(private readonly hasher: PasswordHasher) {}

  hash(password: string): Promise<string> {
    return this.limit.run(() => this.hasher.hash(password));
  }

  /**
   * Kiểm tra trong thời gian cố định. `stored` không phải hash scrypt (seed chưa đặt mật khẩu) hoặc không có
   * thì PasswordHasher kiểm một hash giả và trả false, nên không lộ tài khoản nào tồn tại.
   */
  verify(password: string, stored: string | null | undefined): Promise<boolean> {
    const hash = stored?.startsWith(SCRYPT_HASH_PREFIX) ? stored : undefined;
    return this.limit.run(async () => (await this.hasher.verify(password, hash)) && hash !== undefined);
  }
}
