import { PasswordHasher } from '@nestjs/authentication';
import { MAX_CONCURRENT_PASSWORD_WORK, newPasswordSchema, PasswordService } from './password.service';

describe('PasswordService', () => {
  const hasher = new PasswordHasher({ logN: 10 });

  it('băm rồi kiểm tra được; hash dạng scrypt', async () => {
    const service = new PasswordService(hasher);
    const hash = await service.hash('Mat-khau-123');
    expect(hash.startsWith('$scrypt$')).toBe(true);
    await expect(service.verify('Mat-khau-123', hash)).resolves.toBe(true);
    await expect(service.verify('sai', hash)).resolves.toBe(false);
  });

  it('placeholder của seed hoặc không có hash: luôn false', async () => {
    const service = new PasswordService(hasher);
    await expect(service.verify('!seed-chua-dat-mat-khau', '!seed-chua-dat-mat-khau')).resolves.toBe(false);
    await expect(service.verify('bat-ky', null)).resolves.toBe(false);
  });

  it('băm và kiểm tra dùng chung một giới hạn: không quá MAX_CONCURRENT_PASSWORD_WORK việc chạy cùng lúc', async () => {
    let running = 0;
    let peak = 0;
    const slow = async <T>(value: T) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 10));
      running--;
      return value;
    };
    const fake = {
      hash: () => slow('$scrypt$x'),
      verify: () => slow(true),
    } as unknown as PasswordHasher;
    const service = new PasswordService(fake);

    await Promise.all([
      service.hash('a'),
      service.hash('b'),
      service.verify('c', '$scrypt$x'),
      service.verify('d', '$scrypt$x'),
      service.hash('e'),
    ]);
    expect(peak).toBe(MAX_CONCURRENT_PASSWORD_WORK);
  });
});

describe('newPasswordSchema', () => {
  it('8–128 ký tự, giữ nguyên khoảng trắng', () => {
    expect(newPasswordSchema.safeParse('1234567').success).toBe(false);
    expect(newPasswordSchema.safeParse('test-1234').success).toBe(true);
    expect(newPasswordSchema.safeParse(' mat khau ').data).toBe(' mat khau ');
    expect(newPasswordSchema.safeParse('x'.repeat(129)).success).toBe(false);
  });
});
