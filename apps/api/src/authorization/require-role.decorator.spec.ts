import { Controller, Get, type INestApplication, Param } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthorizationModule, AuthorizationService, Can } from '@nestjs/authorization';
import request from 'supertest';
import type { AuthUser, AuthUserRole } from '../auth/auth.types';
import { BranchRolePolicy } from './branch-role.policy';
import { RequireRole } from './require-role.decorator';
import { MANAGER_ROLES, STAFF_ROLES } from './roles';

/**
 * Cơ chế phân quyền chạy trong một app Nest nhỏ, không cần DB hay JWT: header `x-user` chọn người dùng giả
 * (thay cho guard đăng nhập), guard phân quyền chạy thật.
 */
const A = { id: '00000000-0000-4000-b000-00000000000a', code: 'A', name: 'Chi nhánh A' };
const B_ID = '00000000-0000-4000-b000-00000000000b';

const user = (id: string, roles: AuthUserRole[] | undefined): AuthUser => ({
  id,
  organizationId: '00000000-0000-4000-a000-000000000001',
  fullName: null,
  email: null,
  phone: null,
  memberCode: id,
  roles,
});

const USERS: Record<string, AuthUser> = {
  owner: user('owner', [{ role: 'owner', branch: null }]),
  staffA: user('staffA', [{ role: 'staff', branch: A }]),
  customer: user('customer', [{ role: 'customer', branch: null }]),
  noRolesLoaded: user('noRolesLoaded', undefined),
};

@Controller()
class TestController {
  constructor(private readonly authorization: AuthorizationService) {}

  @Get('branches/:branchId/staff-only')
  @RequireRole(STAFF_ROLES, { branchParam: 'branchId' })
  atBranch() {
    return 'ok';
  }

  @Get('manager-only')
  @RequireRole(MANAGER_ROLES)
  anyBranch() {
    return 'ok';
  }

  /** Chi nhánh nằm ở bản ghi: service kiểm tra sau khi "tải" (ở đây lấy thẳng từ param). */
  @Get('records/:recordBranch')
  @RequireRole(STAFF_ROLES, { recordBranch: 'bản ghi' })
  async record(@Param('recordBranch') recordBranch: string) {
    const current = USERS.staffA;
    await this.authorization.authorize(BranchRolePolicy, 'has', current, STAFF_ROLES, recordBranch);
    return 'ok';
  }

  @Get('misconfigured/:id')
  @RequireRole(STAFF_ROLES, { branchParam: 'branchId' })
  misconfigured() {
    return 'ok';
  }

  @Get('signed-in')
  @Can.Anyone()
  signedIn() {
    return 'ok';
  }

  @Get('undeclared')
  undeclared() {
    return 'ok';
  }
}

describe('@RequireRole (guard phân quyền)', () => {
  let app: INestApplication;
  const get = (path: string, who?: string) => {
    const req = request(app.getHttpServer()).get(path);
    return who ? req.set('x-user', who) : req;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot({ policies: [BranchRolePolicy] })],
      controllers: [TestController],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    // Thay guard đăng nhập: gắn request.user, chỗ guard phân quyền đọc.
    app.use((req: { headers: Record<string, string | undefined>; user?: AuthUser | null }, _res: unknown, next: () => void) => {
      const who = req.headers['x-user'];
      req.user = who ? (USERS[who] ?? null) : null;
      next();
    });
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('chủ chuỗi qua được mọi chi nhánh', async () => {
    await get(`/branches/${A.id}/staff-only`, 'owner').expect(200);
    await get(`/branches/${B_ID}/staff-only`, 'owner').expect(200);
  });

  it('nhân viên chỉ qua chi nhánh của mình; sai chi nhánh thì 403 kèm lý do tiếng Việt', async () => {
    await get(`/branches/${A.id}/staff-only`, 'staffA').expect(200);
    const res = await get(`/branches/${B_ID}/staff-only`, 'staffA').expect(403);
    expect(res.body.message).toBe('Bạn không có vai trò chủ chuỗi, quản lý chi nhánh hoặc nhân viên tại chi nhánh này.');
  });

  it('khách hàng bị chặn 403; chưa đăng nhập thì 401', async () => {
    const res = await get(`/branches/${A.id}/staff-only`, 'customer').expect(403);
    expect(res.body.message).toBe('Thao tác này cần vai trò chủ chuỗi, quản lý chi nhánh hoặc nhân viên.');
    await get(`/branches/${A.id}/staff-only`).expect(401);
  });

  it('người dùng chưa nạp vai trò bị coi như không có vai trò (từ chối)', async () => {
    await get(`/branches/${A.id}/staff-only`, 'noRolesLoaded').expect(403);
  });

  it('không có param chi nhánh: chỉ xét vai trò', async () => {
    await get('/manager-only', 'owner').expect(200);
    const res = await get('/manager-only', 'staffA').expect(403);
    expect(res.body.message).toBe('Thao tác này cần vai trò chủ chuỗi hoặc quản lý chi nhánh.');
  });

  it('chi nhánh lấy từ bản ghi: guard cho nhân viên qua, service chặn khi bản ghi ở chi nhánh khác', async () => {
    await get(`/records/${A.id}`, 'staffA').expect(200);
    const res = await get(`/records/${B_ID}`, 'staffA').expect(403);
    expect(res.body.message).toContain('tại chi nhánh này');
    await get(`/records/${A.id}`, 'customer').expect(403);
  });

  it('khai báo sai tên param chi nhánh: lỗi 500, không lặng lẽ bỏ qua kiểm tra', async () => {
    await get(`/misconfigured/${A.id}`, 'owner').expect(500);
  });

  it('@Can.Anyone(): đăng nhập là đủ', async () => {
    await get('/signed-in', 'customer').expect(200);
  });

  it('route không khai báo quyền bị chặn (từ chối mặc định)', async () => {
    await get('/undeclared', 'owner').expect(403);
    await get('/undeclared').expect(401);
  });
});
