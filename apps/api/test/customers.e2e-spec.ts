/**
 * Test tích hợp phân hệ A: quản lý khách hàng (danh sách, chi tiết, lịch sử, sửa) trên PostgreSQL thật, app chạy
 * bằng role basement_app nên RLS có hiệu lực. Dữ liệu nằm trong hai tổ chức riêng (M và N), tạo bằng DIRECT_URL
 * và xóa khi xong.
 *
 * Kiểm tra: danh sách chỉ gồm khách (nhờ policy user_roles_select_staff_customer, không lẫn tài khoản nhân viên),
 * lịch sử phiên/hóa đơn cô lập theo chi nhánh, cô lập tổ chức, và quyền sửa (nhân viên: khách vãng lai;
 * chủ chuỗi: tài khoản khách).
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
import { deletePricing, deleteSessionsAndBilling } from './billing-fixtures';

const ORG_M = '00000000-0000-4000-a000-0000000000a1';
const ORG_N = '00000000-0000-4000-a000-0000000000a2';
const BRANCH_M1 = '00000000-0000-4000-b000-0000000000a1';
const BRANCH_M2 = '00000000-0000-4000-b000-0000000000a2';
const BRANCH_N1 = '00000000-0000-4000-b000-0000000000a3';
const OWNER_M = '00000000-0000-4000-c000-0000000000a1';
const MGR_M1 = '00000000-0000-4000-c000-0000000000a2';
const STAFF_M1 = '00000000-0000-4000-c000-0000000000a3';
const STAFF_M2 = '00000000-0000-4000-c000-0000000000a4';
const CUST_M = '00000000-0000-4000-c000-0000000000a5'; // tài khoản khách, có gói tháng, phiên ở M1 và M2
const GUEST_M = '00000000-0000-4000-c000-0000000000a6'; // khách vãng lai, đang ngồi ở M1
const LOCKED_M = '00000000-0000-4000-c000-0000000000a7'; // tài khoản khách đã khóa
const STAFF_N = '00000000-0000-4000-c000-0000000000a8';
const CUST_N = '00000000-0000-4000-c000-0000000000a9';
const SESSION_M1 = '00000000-0000-4000-d000-0000000000a1';
const SESSION_M2 = '00000000-0000-4000-d000-0000000000a2';
const SESSION_GUEST = '00000000-0000-4000-d000-0000000000a3';
const PLAN_M = '00000000-0000-4000-e000-0000000000a1';
const CUST_PHONE = '0913000001';
const GUEST_PHONE = '0913000002';

const TEST_ORGS = [ORG_M, ORG_N];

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
  await deleteSessionsAndBilling(db, TEST_ORGS);
  await deletePricing(db, TEST_ORGS);
  await db.query('DELETE FROM user_roles WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM users WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM branches WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM organizations WHERE id = ANY($1)', [TEST_ORGS]);
}

async function insertTestData(db: Client) {
  await db.query(
    `INSERT INTO organizations (id, name, slug) VALUES ($1, 'E2E M', 'e2e-cust-m'), ($2, 'E2E N', 'e2e-cust-n')`,
    [ORG_M, ORG_N],
  );
  await db.query(
    `INSERT INTO branches (id, organization_id, code, name, capacity) VALUES
       ($1, $4, 'M1', 'E2E M Một', 10), ($2, $4, 'M2', 'E2E M Hai', 10), ($3, $5, 'N1', 'E2E N Một', 10)`,
    [BRANCH_M1, BRANCH_M2, BRANCH_N1, ORG_M, ORG_N],
  );
  await db.query(
    `INSERT INTO users (id, organization_id, full_name, phone, email, password_hash, member_code, is_guest, deleted_at) VALUES
       ($1, $10, 'Chủ M', NULL, 'e2e.owner.m@test.local', '!e2e', 'E2E-OM', false, NULL),
       ($2, $10, 'QL M1', NULL, 'e2e.mgr.m1@test.local', '!e2e', 'E2E-MM1', false, NULL),
       ($3, $10, 'NV M1', NULL, 'e2e.staff.m1@test.local', '!e2e', 'E2E-SM1', false, NULL),
       ($4, $10, 'NV M2', NULL, 'e2e.staff.m2@test.local', '!e2e', 'E2E-SM2', false, NULL),
       ($5, $10, 'Khách M', $12, NULL, '!e2e', 'E2E-CM', false, NULL),
       ($6, $10, 'Vãng lai M', $13, NULL, NULL, 'E2E-GM', true, NULL),
       ($7, $10, 'Khách đã khóa', NULL, 'e2e.locked.m@test.local', '!e2e', 'E2E-LM', false, now()),
       ($8, $11, 'NV N', NULL, 'e2e.staff.n@test.local', '!e2e', 'E2E-SN', false, NULL),
       ($9, $11, 'Khách N', NULL, 'e2e.cust.n@test.local', '!e2e', 'E2E-CN', false, NULL)`,
    [OWNER_M, MGR_M1, STAFF_M1, STAFF_M2, CUST_M, GUEST_M, LOCKED_M, STAFF_N, CUST_N, ORG_M, ORG_N, CUST_PHONE, GUEST_PHONE],
  );
  await db.query(
    `INSERT INTO user_roles (organization_id, user_id, branch_id, role) VALUES
       ($1, $3, NULL, 'owner'), ($1, $4, $11, 'branch_manager'), ($1, $5, $11, 'staff'), ($1, $6, $12, 'staff'),
       ($1, $7, NULL, 'customer'), ($1, $8, NULL, 'customer'),
       ($2, $9, $13, 'staff'), ($2, $10, NULL, 'customer')`,
    [ORG_M, ORG_N, OWNER_M, MGR_M1, STAFF_M1, STAFF_M2, CUST_M, LOCKED_M, STAFF_N, CUST_N, BRANCH_M1, BRANCH_M2, BRANCH_N1],
  );
  await db.query(
    `INSERT INTO membership_plans (id, organization_id, name, seating_type, duration_days, price)
     VALUES ($1, $2, 'Gói tháng', 'laptop', 30, 500000)`,
    [PLAN_M, ORG_M],
  );
  // Khoảng rộng quanh hôm nay để không lệch giữa giờ UTC của DB và giờ Việt Nam.
  await db.query(
    `INSERT INTO memberships (organization_id, customer_id, plan_id, seating_type, starts_on, ends_on, status)
     VALUES ($1, $2, $3, 'laptop', CURRENT_DATE - 5, CURRENT_DATE + 20, 'active')`,
    [ORG_M, CUST_M, PLAN_M],
  );
  // Khách M: một phiên đã đóng ở M1 (hôm qua) và một ở M2 (2 ngày trước). Vãng lai M: đang ngồi ở M1.
  await db.query(
    `INSERT INTO seat_sessions (id, organization_id, branch_id, customer_id, seating_type, status, started_at, ended_at,
                                closed_at, closed_by, close_type, opened_by) VALUES
       ($1, $3, $4, $6, 'laptop', 'closed', now() - interval '26 hours', now() - interval '24 hours',
        now() - interval '24 hours', $7, 'normal', $7),
       ($2, $3, $5, $6, 'no_laptop', 'closed', now() - interval '50 hours', now() - interval '48 hours',
        now() - interval '48 hours', $8, 'normal', $8)`,
    [SESSION_M1, SESSION_M2, ORG_M, BRANCH_M1, BRANCH_M2, CUST_M, STAFF_M1, STAFF_M2],
  );
  await db.query(
    `INSERT INTO seat_sessions (id, organization_id, branch_id, customer_id, seating_type, opened_by)
     VALUES ($1, $2, $3, $4, 'laptop', $5)`,
    [SESSION_GUEST, ORG_M, BRANCH_M1, GUEST_M, STAFF_M1],
  );
  await db.query(
    `INSERT INTO invoices (organization_id, branch_id, customer_id, seat_session_id, code, seat_amount, total_amount,
                           status, paid_at, created_by) VALUES
       ($1, $2, $4, $5, 'HD-E2E-CM1', 14000, 14000, 'paid', now(), $7),
       ($1, $3, $4, $6, 'HD-E2E-CM2', 8000, 8000, 'unpaid', NULL, $8)`,
    [ORG_M, BRANCH_M1, BRANCH_M2, CUST_M, SESSION_M1, SESSION_M2, STAFF_M1, STAFF_M2],
  );
}

interface CustomerBody {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  isGuest: boolean;
  lockedAt: string | null;
  activeMembership: { endsOn: string } | null;
  lastVisitAt: string | null;
  activeSession?: { branch: { id: string }; startedAt: string } | null;
}

interface PageBody<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

describe('Phân hệ A: quản lý khách hàng (e2e)', () => {
  let app: INestApplication;
  let db: Client;
  const token: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const as = (userId: string) => ({ Authorization: `Bearer ${token[userId]}` });
  const listAs = async (userId: string, query = '') => {
    const res = await api().get(`/customers${query}`).set(as(userId)).expect(200);
    return res.body as PageBody<CustomerBody>;
  };
  const ids = (page: PageBody<{ id: string }>) => page.items.map((item) => item.id).sort();

  beforeAll(async () => {
    db = new Client({ connectionString: assertLocalDatabase(process.env.DIRECT_URL) });
    await db.connect();
    await removeTestData(db);
    await insertTestData(db);

    process.env.DEFAULT_ORGANIZATION_ID = ORG_M;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const tokens = app.get(TokenService);
    for (const [userId, org] of [
      [OWNER_M, ORG_M],
      [MGR_M1, ORG_M],
      [STAFF_M1, ORG_M],
      [STAFF_M2, ORG_M],
      [CUST_M, ORG_M],
      [STAFF_N, ORG_N],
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

  describe('Danh sách', () => {
    it('nhân viên thấy khách vãng lai và tài khoản khách, không thấy tài khoản chỉ là nhân viên', async () => {
      for (const viewer of [STAFF_M1, STAFF_M2, MGR_M1, OWNER_M]) {
        const page = await listAs(viewer);
        expect(ids(page)).toEqual([CUST_M, GUEST_M].sort());
        expect(page.total).toBe(2);
      }
    });

    it('lọc đã khóa, loại khách, gói tháng và tìm gần đúng', async () => {
      expect(ids(await listAs(STAFF_M1, '?status=locked'))).toEqual([LOCKED_M]);
      expect(ids(await listAs(STAFF_M1, '?type=guest'))).toEqual([GUEST_M]);
      expect(ids(await listAs(STAFF_M1, '?type=member'))).toEqual([CUST_M]);
      expect(ids(await listAs(STAFF_M1, '?membership=active'))).toEqual([CUST_M]);
      expect(ids(await listAs(STAFF_M1, '?membership=none'))).toEqual([GUEST_M]);
      expect(ids(await listAs(STAFF_M1, '?q=0913000002'))).toEqual([GUEST_M]);
      expect(ids(await listAs(STAFF_M1, '?q=e2e-c'))).toEqual([CUST_M]);
      expect(ids(await listAs(STAFF_M1, '?q=khách%20m'))).toEqual([CUST_M]);
    });

    it('phân trang trả tổng số và đúng số dòng', async () => {
      const first = await listAs(STAFF_M1, '?pageSize=1&page=1');
      const second = await listAs(STAFF_M1, '?pageSize=1&page=2');
      expect(first.total).toBe(2);
      expect(first.items).toHaveLength(1);
      expect(second.items).toHaveLength(1);
      expect(first.items[0].id).not.toBe(second.items[0].id);
    });

    it('gói còn hạn hiện cho mọi chi nhánh; lần ghé gần nhất chỉ tính chi nhánh được xem', async () => {
      const lastVisit = async (viewer: string) => {
        const page = await listAs(viewer, '?type=member');
        return page.items[0];
      };
      const [m1, m2, owner] = await Promise.all([lastVisit(STAFF_M1), lastVisit(STAFF_M2), lastVisit(OWNER_M)]);
      expect(m1.activeMembership).not.toBeNull();
      expect(m2.activeMembership).not.toBeNull();
      // NV M2 chỉ thấy phiên ở M2 (cũ hơn); chủ chuỗi thấy phiên mới nhất (M1).
      expect(new Date(m2.lastVisitAt!).getTime()).toBeLessThan(new Date(m1.lastVisitAt!).getTime());
      expect(owner.lastVisitAt).toBe(m1.lastVisitAt);
    });

    it('tổ chức khác không thấy khách của M; khách và người chưa đăng nhập bị chặn', async () => {
      expect(ids(await listAs(STAFF_N))).toEqual([CUST_N]);
      await api().get('/customers').set(as(CUST_M)).expect(403);
      await api().get('/customers').expect(401);
    });
  });

  describe('Chi tiết và lịch sử', () => {
    it('xem chi tiết khách; phiên đang mở hiện cho cả chi nhánh khác', async () => {
      for (const viewer of [STAFF_M1, STAFF_M2]) {
        const res = await api().get(`/customers/${GUEST_M}`).set(as(viewer)).expect(200);
        expect((res.body as CustomerBody).activeSession?.branch.id).toBe(BRANCH_M1);
      }
      const cust = await api().get(`/customers/${CUST_M}`).set(as(STAFF_M1)).expect(200);
      expect((cust.body as CustomerBody).activeSession).toBeNull();
      const locked = await api().get(`/customers/${LOCKED_M}`).set(as(STAFF_M1)).expect(200);
      expect((locked.body as CustomerBody).lockedAt).not.toBeNull();
    });

    it('tài khoản chỉ là nhân viên và khách của tổ chức khác: 404', async () => {
      await api().get(`/customers/${STAFF_M2}`).set(as(STAFF_M1)).expect(404);
      await api().get(`/customers/${CUST_M}`).set(as(STAFF_N)).expect(404);
      await api().get(`/customers/${CUST_M}/seat-sessions`).set(as(STAFF_N)).expect(404);
    });

    it('lịch sử phiên ngồi cô lập theo chi nhánh; chủ chuỗi thấy tất cả và lọc được', async () => {
      const sessions = async (viewer: string, query = '') => {
        const res = await api().get(`/customers/${CUST_M}/seat-sessions${query}`).set(as(viewer)).expect(200);
        return res.body as PageBody<{ id: string; coveredByMembership: boolean; invoice: { code: string } | null }>;
      };
      expect(ids(await sessions(STAFF_M1))).toEqual([SESSION_M1]);
      expect(ids(await sessions(STAFF_M2))).toEqual([SESSION_M2]);
      const all = await sessions(OWNER_M);
      expect(all.total).toBe(2);
      expect(all.items[0]).toMatchObject({ id: SESSION_M1, invoice: { code: 'HD-E2E-CM1' } });
      expect(ids(await sessions(OWNER_M, `?branchId=${BRANCH_M2}`))).toEqual([SESSION_M2]);
      // NV M1 lọc sang M2: RLS vẫn ẩn, không lỗi.
      expect((await sessions(STAFF_M1, `?branchId=${BRANCH_M2}`)).total).toBe(0);
    });

    it('hóa đơn cô lập theo chi nhánh; lọc theo trạng thái', async () => {
      const invoices = async (viewer: string, query = '') => {
        const res = await api().get(`/customers/${CUST_M}/invoices${query}`).set(as(viewer)).expect(200);
        return res.body as PageBody<{ code: string; kind: string; status: string }>;
      };
      expect((await invoices(STAFF_M1)).items.map((i) => i.code)).toEqual(['HD-E2E-CM1']);
      expect((await invoices(STAFF_M2)).items.map((i) => i.code)).toEqual(['HD-E2E-CM2']);
      const unpaid = await invoices(OWNER_M, '?status=unpaid');
      expect(unpaid.items).toEqual([expect.objectContaining({ code: 'HD-E2E-CM2', kind: 'seat', status: 'unpaid' })]);
    });
  });

  describe('Sửa thông tin', () => {
    it('nhân viên sửa được khách vãng lai', async () => {
      const res = await api()
        .patch(`/customers/${GUEST_M}`)
        .set(as(STAFF_M2))
        .send({ fullName: 'Vãng lai M (đã sửa)' })
        .expect(200);
      expect((res.body as CustomerBody).fullName).toBe('Vãng lai M (đã sửa)');
    });

    it('nhân viên và quản lý chi nhánh không sửa được tài khoản khách: 403', async () => {
      await api().patch(`/customers/${CUST_M}`).set(as(STAFF_M1)).send({ fullName: 'X' }).expect(403);
      await api().patch(`/customers/${CUST_M}`).set(as(MGR_M1)).send({ fullName: 'X' }).expect(403);
    });

    it('chủ chuỗi sửa tài khoản khách; trùng SĐT 409; xóa hết cách đăng nhập 400', async () => {
      const res = await api()
        .patch(`/customers/${CUST_M}`)
        .set(as(OWNER_M))
        .send({ email: 'E2E.Cust.M@Test.Local' })
        .expect(200);
      expect((res.body as CustomerBody).email).toBe('e2e.cust.m@test.local');
      await api().patch(`/customers/${CUST_M}`).set(as(OWNER_M)).send({ phone: GUEST_PHONE }).expect(409);
      await api().patch(`/customers/${CUST_M}`).set(as(OWNER_M)).send({ phone: null, email: null }).expect(400);
    });

    it('khách đã khóa, tài khoản nhân viên, khách tổ chức khác: 404', async () => {
      await api().patch(`/customers/${LOCKED_M}`).set(as(OWNER_M)).send({ fullName: 'X' }).expect(404);
      await api().patch(`/customers/${STAFF_M1}`).set(as(OWNER_M)).send({ fullName: 'X' }).expect(404);
      await api().patch(`/customers/${CUST_M}`).set(as(STAFF_N)).send({ fullName: 'X' }).expect(404);
    });
  });
});
