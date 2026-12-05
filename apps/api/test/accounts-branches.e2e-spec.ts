/**
 * Test tích hợp phân hệ A (quản lý tài khoản và chi nhánh) trên PostgreSQL thật, app chạy bằng role
 * basement_app nên RLS có hiệu lực. Dữ liệu nằm trong hai tổ chức riêng (P và Q, khác tổ chức của test
 * phân hệ B), tạo bằng DIRECT_URL và xóa khi xong.
 *
 * Kiểm tra: phân quyền theo vai trò và chi nhánh (guard API + RLS), cô lập tổ chức, tạo khách tại quầy
 * qua app.register_customer(), tài khoản nhân viên, cấp/thu vai trò, khóa, đặt lại và tự đổi mật khẩu.
 *
 * Chạy: pnpm --filter @basement/api test:e2e   (cần DATABASE_URL, DIRECT_URL, AUTH_JWT_SECRET)
 */
import 'dotenv/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TokenService } from '@nestjs/authentication';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { ORGANIZATION_CLAIM } from '../src/auth/auth.types';
import { PrismaService } from '../src/prisma/prisma.service';

const ORG_P = '00000000-0000-4000-a000-0000000000f1';
const ORG_Q = '00000000-0000-4000-a000-0000000000f2';
const BRANCH_P1 = '00000000-0000-4000-b000-0000000000f1';
const BRANCH_P2 = '00000000-0000-4000-b000-0000000000f2';
const BRANCH_Q1 = '00000000-0000-4000-b000-0000000000f3';
const OWNER_P = '00000000-0000-4000-c000-0000000000f1';
const MGR_P1 = '00000000-0000-4000-c000-0000000000f2'; // quản lý chi nhánh P1
const STAFF_P1 = '00000000-0000-4000-c000-0000000000f3';
const STAFF_P2 = '00000000-0000-4000-c000-0000000000f4';
const CUST_P = '00000000-0000-4000-c000-0000000000f5';
const GUEST_P = '00000000-0000-4000-c000-0000000000f6'; // khách vãng lai, SĐT GUEST_PHONE
const OWNER_Q = '00000000-0000-4000-c000-0000000000f7';
const STAFF_Q = '00000000-0000-4000-c000-0000000000f8';
const CUST_PHONE = '0912000001';
const GUEST_PHONE = '0912000002';

const TEST_ORGS = [ORG_P, ORG_Q];
const PASSWORD = 'test-1234';

/** Chỉ chạy trên DB local/CI: test xóa dữ liệu bằng superuser. */
function assertLocalDatabase(url: string | undefined): string {
  if (!url) {
    throw new Error('Thiếu DIRECT_URL');
  }
  const host = new URL(url).hostname;
  if (!['localhost', '127.0.0.1', '::1', '[::1]', 'postgres'].includes(host)) {
    throw new Error(`Test tích hợp chỉ chạy trên DB local, không chạy trên ${host}`);
  }
  return url;
}

async function removeTestData(db: Client) {
  await db.query('DELETE FROM seat_sessions WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM user_roles WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM users WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM branches WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM organizations WHERE id = ANY($1)', [TEST_ORGS]);
}

async function insertTestData(db: Client) {
  await db.query(`INSERT INTO organizations (id, name, slug) VALUES ($1, 'E2E P', 'e2e-p'), ($2, 'E2E Q', 'e2e-q')`, [
    ORG_P,
    ORG_Q,
  ]);
  await db.query(
    `INSERT INTO branches (id, organization_id, code, name, capacity) VALUES
       ($1, $4, 'P1', 'E2E P Một', 10), ($2, $4, 'P2', 'E2E P Hai', 10), ($3, $5, 'Q1', 'E2E Q Một', 10)`,
    [BRANCH_P1, BRANCH_P2, BRANCH_Q1, ORG_P, ORG_Q],
  );
  await db.query(
    `INSERT INTO users (id, organization_id, full_name, phone, email, password_hash, member_code, is_guest) VALUES
       ($1, $9, 'Chủ P', NULL, 'e2e.owner.p@test.local', '!e2e', 'E2E-OP', false),
       ($2, $9, 'QL P1', NULL, 'e2e.mgr.p1@test.local', '!e2e', 'E2E-MP1', false),
       ($3, $9, 'NV P1', NULL, 'e2e.staff.p1@test.local', '!e2e', 'E2E-SP1', false),
       ($4, $9, 'NV P2', NULL, 'e2e.staff.p2@test.local', '!e2e', 'E2E-SP2', false),
       ($5, $9, 'Khách P', $11, NULL, '!e2e', 'E2E-CP', false),
       ($6, $9, 'Vãng lai P', $12, NULL, NULL, 'VL-E2EOLD01', true),
       ($7, $10, 'Chủ Q', NULL, 'e2e.owner.q@test.local', '!e2e', 'E2E-OQ', false),
       ($8, $10, 'NV Q', NULL, 'e2e.staff.q@test.local', '!e2e', 'E2E-SQ', false)`,
    [OWNER_P, MGR_P1, STAFF_P1, STAFF_P2, CUST_P, GUEST_P, OWNER_Q, STAFF_Q, ORG_P, ORG_Q, CUST_PHONE, GUEST_PHONE],
  );
  await db.query(
    `INSERT INTO user_roles (organization_id, user_id, branch_id, role) VALUES
       ($1, $3, NULL, 'owner'), ($1, $4, $10, 'branch_manager'), ($1, $5, $10, 'staff'), ($1, $6, $11, 'staff'),
       ($1, $7, NULL, 'customer'), ($2, $8, NULL, 'owner'), ($2, $9, $12, 'staff')`,
    [ORG_P, ORG_Q, OWNER_P, MGR_P1, STAFF_P1, STAFF_P2, CUST_P, OWNER_Q, STAFF_Q, BRANCH_P1, BRANCH_P2, BRANCH_Q1],
  );
}

interface AccountBody {
  id: string;
  memberCode: string;
  lockedAt: string | null;
  roles: { id: string; role: string; branch: { id: string } | null }[];
}

describe('Phân hệ A: quản lý tài khoản và chi nhánh (e2e)', () => {
  let app: INestApplication;
  let db: Client;
  const token: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const as = (userId: string) => ({ Authorization: `Bearer ${token[userId]}` });
  const login = (loginName: string, password: string) => api().post('/auth/login').send({ login: loginName, password });

  beforeAll(async () => {
    db = new Client({ connectionString: assertLocalDatabase(process.env.DIRECT_URL) });
    await db.connect();
    await removeTestData(db);
    await insertTestData(db);

    // Đăng nhập và trang công khai dùng tổ chức mặc định: trỏ vào tổ chức P.
    process.env.DEFAULT_ORGANIZATION_ID = ORG_P;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const tokens = app.get(TokenService);
    for (const [userId, org] of [
      [OWNER_P, ORG_P],
      [MGR_P1, ORG_P],
      [STAFF_P1, ORG_P],
      [STAFF_P2, ORG_P],
      [CUST_P, ORG_P],
      [OWNER_Q, ORG_Q],
      [STAFF_Q, ORG_Q],
    ]) {
      const issued = await tokens.issue(userId, { method: 'password', claims: { [ORGANIZATION_CLAIM]: org } });
      token[userId] = issued.accessToken;
    }
  });

  afterAll(async () => {
    await app?.close();
    if (db) {
      await removeTestData(db);
      await db.end();
    }
  });

  describe('chi nhánh', () => {
    it('danh sách công khai chỉ có chi nhánh của tổ chức mình, tiền là number', async () => {
      const res = await api().get('/branches').expect(200);
      expect(res.body.map((b: { code: string }) => b.code)).toEqual(['P1', 'P2']);
      expect(res.body[0]).toMatchObject({ capacity: 10, lateFeePerDay: 0, lockedAt: null });
      await api().get(`/branches/${BRANCH_Q1}`).expect(404);
    });

    it('chỉ chủ chuỗi thêm chi nhánh; mã trùng thì 409', async () => {
      const body = { code: 'p9', name: 'E2E P Chín', capacity: 5, openingHours: { open: '07:00', close: '23:00' } };
      await api().post('/branches').send(body).expect(401);
      await api().post('/branches').set(as(MGR_P1)).send(body).expect(403);
      await api().post('/branches').set(as(STAFF_P1)).send(body).expect(403);

      const created = await api().post('/branches').set(as(OWNER_P)).send(body).expect(201);
      expect(created.body).toMatchObject({ code: 'P9', capacity: 5, openingHours: { open: '07:00', close: '23:00' } });
      await api().post('/branches').set(as(OWNER_P)).send(body).expect(409);
      // Cùng mã ở tổ chức khác thì được (mã chỉ duy nhất trong tổ chức).
      await api().post('/branches').set(as(OWNER_Q)).send(body).expect(201);
    });

    it('quản lý chỉ sửa chi nhánh của mình; chủ chuỗi tổ chức khác không thấy chi nhánh (404)', async () => {
      const ok = await api()
        .patch(`/branches/${BRANCH_P1}`)
        .set(as(MGR_P1))
        .send({ name: 'E2E P Một (mới)', lateFeePerDay: 7000 })
        .expect(200);
      expect(ok.body).toMatchObject({ name: 'E2E P Một (mới)', lateFeePerDay: 7000, code: 'P1' });

      await api().patch(`/branches/${BRANCH_P2}`).set(as(MGR_P1)).send({ capacity: 3 }).expect(403);
      await api().patch(`/branches/${BRANCH_P1}`).set(as(STAFF_P1)).send({ capacity: 3 }).expect(403);
      await api().patch(`/branches/${BRANCH_P1}`).set(as(OWNER_Q)).send({ capacity: 3 }).expect(404);
      await api().patch(`/branches/${BRANCH_P1}`).set(as(OWNER_P)).send({ code: 'ZZ' }).expect(400);
    });

    it('không giảm sức chứa dưới số khách đang ngồi, không khóa chi nhánh còn khách', async () => {
      await api()
        .post(`/branches/${BRANCH_P1}/seat-sessions`)
        .set(as(STAFF_P1))
        .send({ seatingType: 'laptop', memberCode: 'E2E-CP' })
        .expect(201);
      await api()
        .post(`/branches/${BRANCH_P1}/seat-sessions`)
        .set(as(STAFF_P1))
        .send({ seatingType: 'laptop', guest: { phone: GUEST_PHONE } })
        .expect(201);

      await api().patch(`/branches/${BRANCH_P1}`).set(as(MGR_P1)).send({ capacity: 1 }).expect(409);
      await api().patch(`/branches/${BRANCH_P1}`).set(as(MGR_P1)).send({ capacity: 2 }).expect(200);
      await api().post(`/branches/${BRANCH_P1}/lock`).set(as(OWNER_P)).expect(409);

      // Chủ chuỗi không khóa được tài khoản khách đang ngồi.
      await api().post(`/accounts/${CUST_P}/lock`).set(as(OWNER_P)).expect(409);
      await db.query('DELETE FROM seat_sessions WHERE organization_id = ANY($1)', [TEST_ORGS]);
    });

    it('chỉ chủ chuỗi khóa/mở chi nhánh; chi nhánh khóa không hiện công khai và không check-in được', async () => {
      await api().post(`/branches/${BRANCH_P2}/lock`).set(as(MGR_P1)).expect(403);
      // Quản lý của chính chi nhánh cũng không khóa được (RLS cho phép, API chặn).
      await api().post(`/branches/${BRANCH_P1}/lock`).set(as(MGR_P1)).expect(403);

      const locked = await api().post(`/branches/${BRANCH_P2}/lock`).set(as(OWNER_P)).expect(200);
      expect(locked.body.lockedAt).not.toBeNull();
      expect((await api().get('/branches')).body.map((b: { code: string }) => b.code)).not.toContain('P2');
      await api().get('/branches/locked').set(as(MGR_P1)).expect(403);
      const lockedList = await api().get('/branches/locked').set(as(OWNER_P)).expect(200);
      expect(lockedList.body.map((b: { id: string }) => b.id)).toEqual([BRANCH_P2]);
      await api()
        .post(`/branches/${BRANCH_P2}/seat-sessions`)
        .set(as(STAFF_P2))
        .send({ seatingType: 'laptop', memberCode: 'E2E-CP' })
        .expect(404);

      await api().post(`/branches/${BRANCH_P2}/unlock`).set(as(OWNER_P)).expect(200);
      await api().post(`/branches/${BRANCH_P2}/unlock`).set(as(OWNER_P)).expect(404);
    });
  });

  describe('tạo tài khoản khách tại quầy', () => {
    const newCustomer = { fullName: 'Khách Mới', phone: '0912000099', password: PASSWORD };

    it('chưa đăng nhập hoặc là khách hàng: không gọi được đăng ký khách hay tra cứu', async () => {
      await api().post('/customers').send(newCustomer).expect(401);
      await api().post('/customers').set(as(CUST_P)).send(newCustomer).expect(403);
      await api().get(`/customers/lookup?phone=${CUST_PHONE}`).expect(401);
      await api().get(`/customers/lookup?phone=${CUST_PHONE}`).set(as(CUST_P)).expect(403);
    });

    it('nhân viên tạo tài khoản mới; khách đăng nhập bằng SĐT và mật khẩu ban đầu', async () => {
      const res = await api().post('/customers').set(as(STAFF_P1)).send(newCustomer).expect(201);
      expect(res.body).toMatchObject({ upgraded: false, customer: { isGuest: false, phone: '0912000099' } });
      expect(res.body.customer.memberCode).toMatch(/^BSM-[2-9A-HJKMNP-Z]{8}$/);

      const signedIn = await login('0912000099', PASSWORD).expect(200);
      const me = await api().get('/auth/me').set({ Authorization: `Bearer ${signedIn.body.accessToken}` }).expect(200);
      expect(me.body.roles).toEqual([{ role: 'customer', branch: null }]);

      // Số đã có tài khoản: 409, không tạo trùng.
      await api().post('/customers').set(as(STAFF_P1)).send(newCustomer).expect(409);
      await api().post('/customers').set(as(STAFF_P2)).send({ ...newCustomer, phone: CUST_PHONE }).expect(409);
    });

    it('trùng SĐT khách vãng lai: nâng chính khách đó (giữ id và mã thành viên cũ)', async () => {
      const res = await api()
        .post('/customers')
        .set(as(STAFF_P2))
        .send({ fullName: 'Vãng lai đã đăng ký', phone: GUEST_PHONE, email: 'VL.P@Test.local', password: PASSWORD })
        .expect(201);
      expect(res.body).toMatchObject({
        upgraded: true,
        customer: { id: GUEST_P, memberCode: 'VL-E2EOLD01', isGuest: false, email: 'vl.p@test.local' },
      });
      await login('vl.p@test.local', PASSWORD).expect(200);
    });

    it('tra cứu khớp chính xác, cô lập theo tổ chức', async () => {
      const found = await api().get(`/customers/lookup?phone=${CUST_PHONE}`).set(as(STAFF_P1)).expect(200);
      expect(found.body.customer).toMatchObject({ id: CUST_P, memberCode: 'E2E-CP', isGuest: false });
      const byCode = await api().get('/customers/lookup?memberCode=e2e-cp').set(as(STAFF_P1)).expect(200);
      expect(byCode.body.customer.id).toBe(CUST_P);
      const partial = await api().get('/customers/lookup?phone=09120000').set(as(STAFF_P1)).expect(200);
      expect(partial.body.customer).toBeNull();

      const otherOrg = await api().get(`/customers/lookup?phone=${CUST_PHONE}`).set(as(STAFF_Q)).expect(200);
      expect(otherOrg.body.customer).toBeNull();
    });
  });

  describe('tài khoản nhân viên và vai trò', () => {
    const staffBody = (phone: string) => ({ fullName: 'NV mới', phone, password: PASSWORD });
    let newStaffId: string;

    it('nhân viên không tạo được tài khoản nhân viên; quản lý chỉ tạo ở chi nhánh mình, chỉ vai trò staff', async () => {
      await api().post(`/branches/${BRANCH_P1}/staff-accounts`).set(as(STAFF_P1)).send(staffBody('0912000201')).expect(403);
      await api().post(`/branches/${BRANCH_P2}/staff-accounts`).set(as(MGR_P1)).send(staffBody('0912000201')).expect(403);
      await api()
        .post(`/branches/${BRANCH_P1}/staff-accounts`)
        .set(as(MGR_P1))
        .send({ ...staffBody('0912000201'), role: 'branch_manager' })
        .expect(403);
      await api().post(`/branches/${BRANCH_Q1}/staff-accounts`).set(as(OWNER_P)).send(staffBody('0912000201')).expect(404);

      const res = await api().post(`/branches/${BRANCH_P1}/staff-accounts`).set(as(MGR_P1)).send(staffBody('0912000201')).expect(201);
      const account = res.body as AccountBody;
      newStaffId = account.id;
      expect(account.roles).toEqual([{ id: expect.any(String), role: 'staff', branch: expect.objectContaining({ id: BRANCH_P1 }) }]);
      expect(account.memberCode).toMatch(/^BSM-/);
      await login('0912000201', PASSWORD).expect(200);

      // SĐT đã có tài khoản: 409 và gợi ý dùng "Cấp vai trò".
      const dup = await api().post(`/branches/${BRANCH_P1}/staff-accounts`).set(as(MGR_P1)).send(staffBody(CUST_PHONE)).expect(409);
      expect(dup.body.message).toContain('Cấp vai trò');
    });

    it('quản lý P1 không cấp được vai trò ở P2, không cấp quản lý; cấp staff ở P1 rồi thu hồi được', async () => {
      await api().post(`/branches/${BRANCH_P2}/roles`).set(as(MGR_P1)).send({ userId: CUST_P, role: 'staff' }).expect(403);
      await api()
        .post(`/branches/${BRANCH_P1}/roles`)
        .set(as(MGR_P1))
        .send({ userId: CUST_P, role: 'branch_manager' })
        .expect(403);
      await api().post(`/branches/${BRANCH_P1}/roles`).set(as(STAFF_P1)).send({ userId: CUST_P, role: 'staff' }).expect(403);
      // Không cấp vai trò cho người của tổ chức khác (RLS không thấy người đó).
      await api().post(`/branches/${BRANCH_P1}/roles`).set(as(OWNER_P)).send({ userId: STAFF_Q, role: 'staff' }).expect(404);

      const granted = await api()
        .post(`/branches/${BRANCH_P1}/roles`)
        .set(as(MGR_P1))
        .send({ userId: CUST_P, role: 'staff' })
        .expect(201);
      const staffRole = (granted.body as AccountBody).roles.find((r) => r.role === 'staff')!;
      await api().post(`/branches/${BRANCH_P1}/roles`).set(as(MGR_P1)).send({ userId: CUST_P, role: 'staff' }).expect(409);

      const revoked = await api().post(`/user-roles/${staffRole.id}/revoke`).set(as(MGR_P1)).expect(200);
      expect((revoked.body as AccountBody).roles.some((r) => r.role === 'staff')).toBe(false);
    });

    it('quản lý P1 không thu được vai trò ở P2 (RLS không cho thấy: 404); chủ chuỗi gán quản lý chi nhánh', async () => {
      const { rows } = await db.query<{ id: string }>(`SELECT id FROM user_roles WHERE user_id = $1 AND role = 'staff'`, [
        STAFF_P2,
      ]);
      await api().post(`/user-roles/${rows[0].id}/revoke`).set(as(MGR_P1)).expect(404);
      await api().post(`/user-roles/${rows[0].id}/revoke`).set(as(STAFF_P1)).expect(403);

      const asManager = await api()
        .post(`/branches/${BRANCH_P2}/roles`)
        .set(as(OWNER_P))
        .send({ userId: newStaffId, role: 'branch_manager' })
        .expect(201);
      const managerRole = (asManager.body as AccountBody).roles.find((r) => r.role === 'branch_manager')!;
      // Quản lý P1 không thấy vai trò ở P2 (404); chủ chuỗi thu được.
      await api().post(`/user-roles/${managerRole.id}/revoke`).set(as(MGR_P1)).expect(404);
      await api().post(`/user-roles/${managerRole.id}/revoke`).set(as(OWNER_P)).expect(200);

      const ownerRole = await db.query<{ id: string }>(`SELECT id FROM user_roles WHERE user_id = $1`, [OWNER_P]);
      await api().post(`/user-roles/${ownerRole.rows[0].id}/revoke`).set(as(OWNER_P)).expect(400);
    });

    it('danh sách: quản lý chỉ thấy nhân viên chi nhánh mình, chủ chuỗi thấy tất cả', async () => {
      const ids = (body: AccountBody[]) => body.map((a) => a.id);
      const mine = await api().get('/accounts').set(as(MGR_P1)).expect(200);
      expect(ids(mine.body)).toEqual(expect.arrayContaining([MGR_P1, STAFF_P1, newStaffId]));
      expect(ids(mine.body)).not.toContain(STAFF_P2);
      expect(ids(mine.body)).not.toContain(STAFF_Q);

      const all = await api().get('/accounts').set(as(OWNER_P)).expect(200);
      expect(ids(all.body)).toEqual(expect.arrayContaining([OWNER_P, MGR_P1, STAFF_P1, STAFF_P2]));
      expect(ids(all.body)).not.toContain(STAFF_Q);

      const p2 = await api().get(`/accounts?branchId=${BRANCH_P2}`).set(as(OWNER_P)).expect(200);
      expect(ids(p2.body)).toEqual([STAFF_P2]);
      const search = await api().get(`/accounts?q=${CUST_PHONE}`).set(as(MGR_P1)).expect(200);
      expect(ids(search.body)).toEqual([CUST_P]);

      await api().get('/accounts').set(as(STAFF_P1)).expect(403);
    });

    it('quản lý không sửa/khóa/đặt lại mật khẩu tài khoản nhân viên (chỉ chủ chuỗi)', async () => {
      await api().patch(`/accounts/${STAFF_P1}`).set(as(MGR_P1)).send({ fullName: 'Đổi tên' }).expect(403);
      await api().post(`/accounts/${STAFF_P1}/lock`).set(as(MGR_P1)).expect(403);
      await api().post(`/accounts/${STAFF_P1}/reset-password`).set(as(MGR_P1)).send({ password: PASSWORD }).expect(403);
    });

    it('RLS vẫn chặn khi bỏ qua guard API: quản lý không sửa được tài khoản nhân viên, không cấp vai trò ở P2', async () => {
      const prisma = app.get(PrismaService);
      const ctx = { organizationId: ORG_P, userId: MGR_P1 };
      const { count } = await prisma.withContext(ctx, (tx) =>
        tx.users.updateMany({ where: { id: STAFF_P1 }, data: { full_name: 'Bị sửa' } }),
      );
      expect(count).toBe(0);
      await expect(
        prisma.withContext(ctx, (tx) =>
          tx.user_roles.create({ data: { organization_id: ORG_P, user_id: CUST_P, branch_id: BRANCH_P2, role: 'staff' } }),
        ),
      ).rejects.toThrow();
    });

    it('chủ chuỗi sửa thông tin; không xóa hết SĐT và email', async () => {
      const res = await api().patch(`/accounts/${STAFF_P2}`).set(as(OWNER_P)).send({ fullName: 'NV P2 (sửa)' }).expect(200);
      expect(res.body.fullName).toBe('NV P2 (sửa)');
      await api().patch(`/accounts/${STAFF_P2}`).set(as(OWNER_P)).send({ email: null }).expect(400);
      await api().patch(`/accounts/${STAFF_P2}`).set(as(OWNER_P)).send({ phone: CUST_PHONE }).expect(409);
      await api().patch(`/accounts/${STAFF_P1}`).set(as(OWNER_Q)).send({ fullName: 'X' }).expect(404);
    });

    it('khóa: có hiệu lực ngay (401), không tự khóa mình; mở khóa thì dùng lại được', async () => {
      await api().post(`/accounts/${OWNER_P}/lock`).set(as(OWNER_P)).expect(409);

      const locked = await api().post(`/accounts/${STAFF_P2}/lock`).set(as(OWNER_P)).expect(200);
      expect(locked.body.lockedAt).not.toBeNull();
      await api().get('/auth/me').set(as(STAFF_P2)).expect(401);

      await api().post(`/accounts/${STAFF_P2}/unlock`).set(as(OWNER_P)).expect(200);
      await api().get('/auth/me').set(as(STAFF_P2)).expect(200);
    });

    it('chủ chuỗi đặt lại mật khẩu: mật khẩu cũ hết dùng được; không đặt lại cho chính mình', async () => {
      await api().post(`/accounts/${newStaffId}/reset-password`).set(as(OWNER_P)).send({ password: 'Mat-khau-moi-1' }).expect(204);
      await login('0912000201', PASSWORD).expect(401);
      await login('0912000201', 'Mat-khau-moi-1').expect(200);

      await api().post(`/accounts/${OWNER_P}/reset-password`).set(as(OWNER_P)).send({ password: 'Mat-khau-moi-1' }).expect(400);
      await api().post(`/accounts/${newStaffId}/reset-password`).set(as(OWNER_P)).send({ password: 'ngan' }).expect(400);
    });
  });

  describe('tự đổi mật khẩu', () => {
    it('phải đăng nhập và nhập đúng mật khẩu hiện tại', async () => {
      await api().post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'Mat-khau-2' }).expect(401);

      const signedIn = await login('0912000099', PASSWORD).expect(200);
      const auth = { Authorization: `Bearer ${signedIn.body.accessToken}` };
      const wrong = await api()
        .post('/auth/change-password')
        .set(auth)
        .send({ currentPassword: 'sai-mat-khau', newPassword: 'Mat-khau-2' })
        .expect(400);
      expect(wrong.body.message).toBe('Mật khẩu hiện tại không đúng.');

      await api().post('/auth/change-password').set(auth).send({ currentPassword: PASSWORD, newPassword: 'Mat-khau-2' }).expect(204);
      await login('0912000099', 'Mat-khau-2').expect(200);
    });
  });
});
