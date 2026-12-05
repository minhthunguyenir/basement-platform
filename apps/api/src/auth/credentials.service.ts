import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from './auth.types';
import { defaultOrganizationId } from './default-organization';
import { PasswordService } from './password.service';

export interface VerifiedCredentials {
  userId: string;
  organizationId: string;
}

interface LoginLookupRow {
  user_id: string;
  password_hash: string | null;
}

/** Kiểm tra email/số điện thoại + mật khẩu, và tự đổi mật khẩu. */
@Injectable()
export class CredentialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  /**
   * Trả về người dùng khi đúng, `null` khi sai. Sai email và sai mật khẩu mất thời gian như nhau
   * (PasswordHasher kiểm một hash giả), nên không lộ tài khoản nào tồn tại.
   * basement_app không được đọc users.password_hash: lấy qua hàm SECURITY DEFINER app.login_lookup().
   */
  async verify(login: string, password: string): Promise<VerifiedCredentials | null> {
    const organizationId = defaultOrganizationId();
    const rows = await this.prisma.withContext({ organizationId }, (tx) =>
      tx.$queryRaw<LoginLookupRow[]>`SELECT user_id, password_hash FROM app.login_lookup(${login})`,
    );
    // Một chuỗi có thể trùng email của người này và số điện thoại của người khác: không đoán, từ chối.
    const found = rows.length === 1 ? rows[0] : undefined;
    const valid = await this.passwords.verify(password, found?.password_hash);
    return valid && found ? { userId: found.user_id, organizationId } : null;
  }

  /**
   * Người dùng tự đổi mật khẩu: phải nhập đúng mật khẩu hiện tại. Sai thì báo 400 (không dùng 401,
   * vì 401 nghĩa là token hỏng và giao diện sẽ đăng xuất).
   * Token đã cấp vẫn dùng được đến khi hết hạn (không có cơ chế thu hồi token).
   */
  async changeOwnPassword(user: AuthUser, currentPassword: string, newPassword: string): Promise<void> {
    if (currentPassword === newPassword) {
      throw new BadRequestException('Mật khẩu mới phải khác mật khẩu hiện tại.');
    }
    const context = { organizationId: user.organizationId, userId: user.id };
    const login = user.email ?? user.phone;
    const rows = login
      ? await this.prisma.withContext(context, (tx) =>
          tx.$queryRaw<LoginLookupRow[]>`SELECT user_id, password_hash FROM app.login_lookup(${login})`,
        )
      : [];
    const own = rows.find((row) => row.user_id === user.id);
    if (!(await this.passwords.verify(currentPassword, own?.password_hash))) {
      throw new BadRequestException('Mật khẩu hiện tại không đúng.');
    }
    const hash = await this.passwords.hash(newPassword);
    // RLS users_update_self: chỉ sửa được dòng của chính mình.
    await this.prisma.withContext(context, (tx) =>
      tx.users.update({ where: { id: user.id }, data: { password_hash: hash }, select: { id: true } }),
    );
  }
}
