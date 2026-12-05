import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AuthenticationError, CurrentUser, Public, TokenService } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AuthUsersService } from './auth-users.service';
import { CredentialsService } from './credentials.service';
import { ORGANIZATION_CLAIM, type AuthUser } from './auth.types';
import { LOGIN_THROTTLER, PASSWORD_THROTTLER } from './login-throttle';
import { newPasswordSchema } from './password.service';

export const loginSchema = z.object({
  /** Email hoặc số điện thoại. */
  login: z.string().trim().min(1).max(255),
  password: z.string().min(1).max(1024),
});
export type LoginDto = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Nhập mật khẩu hiện tại').max(1024),
    newPassword: newPasswordSchema,
  })
  .strict();
export type ChangePasswordDto = z.infer<typeof changePasswordSchema>;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
    private readonly users: AuthUsersService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ [PASSWORD_THROTTLER]: true })
  @ApiOperation({ summary: 'Đăng nhập bằng email hoặc số điện thoại, nhận access token (Bearer, hiệu lực 12 giờ)' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['login', 'password'],
      properties: {
        login: { type: 'string', example: 'staff.hcm@basement.local', description: 'Email hoặc số điện thoại' },
        password: { type: 'string', example: '••••••••' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Đăng nhập thành công',
    schema: {
      type: 'object',
      properties: {
        accessToken: { type: 'string' },
        tokenType: { type: 'string', example: 'Bearer' },
        expiresIn: { type: 'number', example: 43200, description: 'Số giây đến khi token hết hạn' },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Sai email/số điện thoại hoặc mật khẩu' })
  @ApiResponse({ status: 429, description: 'Quá 5 lần thử trong 1 phút cho cùng một tài khoản' })
  async login(@Body({ schema: loginSchema }) body: LoginDto) {
    const verified = await this.credentials.verify(body.login, body.password);
    if (!verified) {
      throw new AuthenticationError('Sai email/số điện thoại hoặc mật khẩu', { code: 'invalid_credentials' });
    }
    const { accessToken, expiresIn } = await this.tokens.issue(verified.userId, {
      method: 'password',
      claims: { [ORGANIZATION_CLAIM]: verified.organizationId },
    });
    return { accessToken, tokenType: 'Bearer', expiresIn };
  }

  @Get('me')
  @Can.Anyone()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Thông tin người dùng đang đăng nhập và các vai trò của họ' })
  @ApiResponse({ status: 401, description: 'Thiếu, sai hoặc hết hạn token' })
  async me(@CurrentUser() user: AuthUser) {
    return { ...user, roles: await this.users.findRoles(user) };
  }

  @Post('change-password')
  @Can.Anyone()
  @HttpCode(204)
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ [LOGIN_THROTTLER]: true })
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Tự đổi mật khẩu (phải nhập đúng mật khẩu hiện tại)',
    description: 'Token đã cấp vẫn dùng được đến khi hết hạn (12 giờ), vì token không thu hồi được.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['currentPassword', 'newPassword'],
      properties: {
        currentPassword: { type: 'string', example: '••••••••' },
        newPassword: { type: 'string', minLength: 8, maxLength: 128, example: '••••••••' },
      },
    },
  })
  @ApiResponse({ status: 204, description: 'Đã đổi mật khẩu' })
  @ApiResponse({ status: 400, description: 'Mật khẩu hiện tại sai, hoặc mật khẩu mới không hợp lệ' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 429, description: 'Quá 5 lần thử trong 1 phút' })
  async changePassword(@CurrentUser() user: AuthUser, @Body({ schema: changePasswordSchema }) body: ChangePasswordDto) {
    await this.credentials.changeOwnPassword(user, body.currentPassword, body.newPassword);
  }
}
