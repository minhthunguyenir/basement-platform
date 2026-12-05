import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ThrottlerModule } from '@nestjs/throttler';
import { BranchRolePolicy } from '../authorization/branch-role.policy';
import { AuthController } from './auth.controller';
import { AuthUsersService } from './auth-users.service';
import { CredentialsService } from './credentials.service';
import { JwtAuth } from './jwt-auth.provider';
import { authThrottlerOptions } from './login-throttle';
import { PasswordService } from './password.service';
import { RlsContextService } from './rls-context.service';
import './auth.types';

/** Độ dài tối thiểu của khóa HS256 mà @nestjs/authentication chấp nhận. */
const MIN_SECRET_BYTES = 32;

function accessTokenSecret(): string {
  const secret = process.env.AUTH_JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < MIN_SECRET_BYTES) {
    throw new Error(
      `AUTH_JWT_SECRET chưa được cấu hình hoặc ngắn hơn ${MIN_SECRET_BYTES} byte (tạo bằng: openssl rand -base64 32)`,
    );
  }
  return secret;
}

/**
 * Đăng nhập bằng mật khẩu, cấp access token JWT (HS256, 12 giờ, không có refresh token: hết hạn thì
 * đăng nhập lại; không cần bảng hay Redis để lưu). Guard toàn cục: mọi route cần token, trừ @Public().
 * POST /auth/login bị giới hạn số lần thử cho mỗi tài khoản, POST /auth/change-password cho mỗi người dùng
 * (xem login-throttle.ts). PasswordService (băm/kiểm tra mật khẩu, một hàng đợi chung) được export cho module khác.
 */
@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      useFactory: () => ({
        accessToken: {
          key: accessTokenSecret(),
          issuer: 'basement-api',
          audience: 'basement-web',
          ttl: '12h',
        },
        refreshToken: false,
      }),
    }),
    // Phân quyền: phải import SAU AuthenticationModule (guard phân quyền đọc người dùng do guard đăng nhập gắn).
    // Guard toàn cục, từ chối mặc định: route nào cũng phải khai báo @RequireRole(...), @Can(...),
    // @Can.Anyone() (đăng nhập là đủ) hoặc @Public().
    AuthorizationModule.forRoot({ policies: [BranchRolePolicy] }),
    ThrottlerModule.forRoot(authThrottlerOptions),
  ],
  controllers: [AuthController],
  providers: [JwtAuth, CredentialsService, AuthUsersService, RlsContextService, PasswordService],
  exports: [AuthUsersService, RlsContextService, PasswordService],
})
export class AuthModule {}
