import { PasswordHasher } from '@nestjs/authentication';
import { CredentialsService } from './credentials.service';
import { PasswordService } from './password.service';
import type { AuthUser } from './auth.types';
import type { PrismaService } from '../prisma/prisma.service';

const ORG = '00000000-0000-4000-a000-000000000001';
const USER = '00000000-0000-4000-c000-000000000003';

describe('CredentialsService.verify', () => {
  // Chi phí scrypt thấp cho test nhanh; định dạng hash giống hệt bản thật.
  const hasher = new PasswordHasher({ logN: 10 });
  let rows: Array<{ user_id: string; password_hash: string | null }>;
  let queryRaw: jest.Mock;
  let withContext: jest.Mock;
  let service: CredentialsService;

  beforeEach(() => {
    process.env.DEFAULT_ORGANIZATION_ID = ORG;
    rows = [];
    queryRaw = jest.fn(() => Promise.resolve(rows));
    withContext = jest.fn((_ctx: unknown, cb: (tx: unknown) => unknown) => cb({ $queryRaw: queryRaw }));
    service = new CredentialsService({ withContext } as unknown as PrismaService, new PasswordService(hasher));
  });

  it('đúng mật khẩu: trả về người dùng và tổ chức, tra cứu qua app.login_lookup() với ngữ cảnh tổ chức', async () => {
    rows = [{ user_id: USER, password_hash: await hasher.hash('Mat-khau-dung-123') }];

    await expect(service.verify('staff.hcm@basement.local', 'Mat-khau-dung-123')).resolves.toEqual({
      userId: USER,
      organizationId: ORG,
    });
    expect(withContext).toHaveBeenCalledWith({ organizationId: ORG }, expect.any(Function));
    const [strings, login] = queryRaw.mock.calls[0] as [TemplateStringsArray, string];
    expect(strings.join('?')).toContain('FROM app.login_lookup(?)');
    expect(login).toBe('staff.hcm@basement.local');
  });

  it('sai mật khẩu: null', async () => {
    rows = [{ user_id: USER, password_hash: await hasher.hash('Mat-khau-dung-123') }];
    await expect(service.verify('staff.hcm@basement.local', 'sai')).resolves.toBeNull();
  });

  it('không có tài khoản: null', async () => {
    await expect(service.verify('khong-ton-tai@basement.local', 'bat-ky')).resolves.toBeNull();
  });

  it('mật khẩu placeholder của seed (không phải hash scrypt): null, kể cả khi nhập đúng chuỗi placeholder', async () => {
    rows = [{ user_id: USER, password_hash: '!seed-chua-dat-mat-khau' }];
    await expect(service.verify('staff.hcm@basement.local', '!seed-chua-dat-mat-khau')).resolves.toBeNull();
  });

  it('chuỗi đăng nhập khớp nhiều người (email người này, số điện thoại người kia): null', async () => {
    const hash = await hasher.hash('Mat-khau-dung-123');
    rows = [
      { user_id: USER, password_hash: hash },
      { user_id: '00000000-0000-4000-c000-000000000011', password_hash: hash },
    ];
    await expect(service.verify('0900000011', 'Mat-khau-dung-123')).resolves.toBeNull();
  });

  it('thiếu DEFAULT_ORGANIZATION_ID: báo lỗi cấu hình, không truy vấn DB', async () => {
    delete process.env.DEFAULT_ORGANIZATION_ID;
    await expect(service.verify('a', 'b')).rejects.toThrow('DEFAULT_ORGANIZATION_ID');
    expect(withContext).not.toHaveBeenCalled();
  });
});

describe('CredentialsService.changeOwnPassword', () => {
  const hasher = new PasswordHasher({ logN: 10 });
  const user: AuthUser = {
    id: USER,
    organizationId: ORG,
    fullName: 'Nhân viên HCM',
    email: 'staff.hcm@basement.local',
    phone: null,
    memberCode: 'BSM-0003',
    roles: [],
  };
  let rows: Array<{ user_id: string; password_hash: string | null }>;
  let update: jest.Mock;
  let withContext: jest.Mock;
  let service: CredentialsService;

  beforeEach(async () => {
    rows = [{ user_id: USER, password_hash: await hasher.hash('Mat-khau-cu-123') }];
    update = jest.fn(() => Promise.resolve({ id: USER }));
    const tx = { $queryRaw: jest.fn(() => Promise.resolve(rows)), users: { update } };
    withContext = jest.fn((_ctx: unknown, cb: (t: unknown) => unknown) => cb(tx));
    service = new CredentialsService({ withContext } as unknown as PrismaService, new PasswordService(hasher));
  });

  it('đúng mật khẩu hiện tại: lưu hash scrypt mới của chính mình, trong ngữ cảnh RLS của người dùng', async () => {
    await service.changeOwnPassword(user, 'Mat-khau-cu-123', 'Mat-khau-moi-456');

    expect(withContext).toHaveBeenCalledWith({ organizationId: ORG, userId: USER }, expect.any(Function));
    const [args] = update.mock.calls[0] as [{ where: { id: string }; data: { password_hash: string } }];
    expect(args.where).toEqual({ id: USER });
    expect(await hasher.verify('Mat-khau-moi-456', args.data.password_hash)).toBe(true);
  });

  it('sai mật khẩu hiện tại: 400, không ghi gì', async () => {
    await expect(service.changeOwnPassword(user, 'sai-mat-khau', 'Mat-khau-moi-456')).rejects.toThrow(
      'Mật khẩu hiện tại không đúng.',
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('chuỗi đăng nhập khớp người khác: không dùng hash của người đó', async () => {
    rows = [{ user_id: '00000000-0000-4000-c000-000000000099', password_hash: rows[0].password_hash }];
    await expect(service.changeOwnPassword(user, 'Mat-khau-cu-123', 'Mat-khau-moi-456')).rejects.toThrow(
      'Mật khẩu hiện tại không đúng.',
    );
  });

  it('mật khẩu mới trùng mật khẩu cũ: 400', async () => {
    await expect(service.changeOwnPassword(user, 'Mat-khau-cu-123', 'Mat-khau-cu-123')).rejects.toThrow(
      'Mật khẩu mới phải khác mật khẩu hiện tại.',
    );
  });
});
