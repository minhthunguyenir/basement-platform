/**
 * Test tích hợp phân hệ C (bảng giá, gói tháng) trên PostgreSQL thật, app chạy bằng role basement_app
 * nên RLS có hiệu lực. Dữ liệu nằm trong hai tổ chức riêng (P và Q), tạo bằng DIRECT_URL và xóa khi xong.
 *
 * Kiểm tra: xem/sửa đơn giá (giá mới áp dụng ngay khi check-out), bán gói tại quầy (hóa đơn đã thu, chặn khách
 * vãng lai và khách đang có gói, hai quầy bán cùng lúc), xem gói, phân quyền và cô lập chi nhánh/tổ chức.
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
import { deletePricing, deleteSessionsAndBilling, insertStandardPricing } from './billing-fixtures';

const ORG_P = '00000000-0000-4000-a000-0000000000c1';
const ORG_Q = '00000000-0000-4000-a000-0000000000c2';
const BRANCH_P1 = '00000000-0000-4000-b000-0000000000c1';
const BRANCH_P2 = '00000000-0000-4000-b000-0000000000c2';
const BRANCH_Q1 = '00000000-0000-4000-b000-0000000000c3';
const STAFF_P1 = '00000000-0000-4000-c000-0000000000c1';
const MANAGER_P1 = '00000000-0000-4000-c000-0000000000c2';
const MANAGER_P2 = '00000000-0000-4000-c000-0000000000c3';
const STAFF_P2 = '00000000-0000-4000-c000-0000000000c4';
const OWNER_Q = '00000000-0000-4000-c000-0000000000c5';
const STAFF_Q = '00000000-0000-4000-c000-0000000000c6';
const CUST = '00000000-0000-4000-c000-0000000000c7'; // mã E2EP-C
const GUEST = '00000000-0000-4000-c000-0000000000c8'; // khách vãng lai, mã E2EP-G
const PLAN = '00000000-0000-4000-d000-0000000000c1';
const OLD_PLAN = '00000000-0000-4000-d000-0000000000c2'; // đã ngừng bán

const TEST_ORGS = [ORG_P, ORG_Q];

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
    `INSERT INTO organizations (id, name, slug) VALUES ($1, 'E2E Giá P', 'e2e-price-p'), ($2, 'E2E Giá Q', 'e2e-price-q')`,
    [ORG_P, ORG_Q],
  );
  await db.query(
    `INSERT INTO branches (id, organization_id, code, name, capacity) VALUES
       ($1, $4, 'PR1', 'Giá Một', 10), ($2, $4, 'PR2', 'Giá Hai', 10), ($3, $5, 'PRQ', 'Giá Khác', 10)`,
    [BRANCH_P1, BRANCH_P2, BRANCH_Q1, ORG_P, ORG_Q],
  );
  await db.query(
    `INSERT INTO users (id, organization_id, full_name, phone, email, password_hash, member_code, is_guest) VALUES
       ($1, $9, 'NV P1', NULL, 'price.s1@test.local', '!e2e', 'E2EP-S1', false),
       ($2, $9, 'QL P1', NULL, 'price.m1@test.local', '!e2e', 'E2EP-M1', false),
       ($3, $9, 'QL P2', NULL, 'price.m2@test.local', '!e2e', 'E2EP-M2', false),
       ($4, $9, 'NV P2', NULL, 'price.s2@test.local', '!e2e', 'E2EP-S2', false),
       ($5, $10, 'Chủ Q', NULL, 'price.oq@test.local', '!e2e', 'E2EP-OQ', false),
       ($6, $10, 'NV Q', NULL, 'price.sq@test.local', '!e2e', 'E2EP-SQ', false),
       ($7, $9, 'Khách C', '0912000007', NULL, '!e2e', 'E2EP-C', false),
       ($8, $9, 'Khách vãng lai', '0912000008', NULL, NULL, 'E2EP-G', true)`,
    [STAFF_P1, MANAGER_P1, MANAGER_P2, STAFF_P2, OWNER_Q, STAFF_Q, CUST, GUEST, ORG_P, ORG_Q],
  );
  await db.query(
    `INSERT INTO user_roles (organization_id, user_id, branch_id, role) VALUES
       ($1, $3, $10, 'staff'), ($1, $4, $10, 'branch_manager'), ($1, $5, $11, 'branch_manager'),
       ($1, $6, $11, 'staff'), ($2, $7, NULL, 'owner'), ($2, $8, $12, 'staff'), ($1, $9, NULL, 'customer')`,
    [ORG_P, ORG_Q, STAFF_P1, MANAGER_P1, MANAGER_P2, STAFF_P2, OWNER_Q, STAFF_Q, CUST, BRANCH_P1, BRANCH_P2, BRANCH_Q1],
  );
  await insertStandardPricing(db, [BRANCH_P1, BRANCH_P2, BRANCH_Q1]);
  await db.query(
    `INSERT INTO membership_plans (id, organization_id, name, seating_type, duration_days, price, deleted_at) VALUES
       ($1, $3, 'Gói tháng', 'laptop', 30, 500000, NULL),
       ($2, $3, 'Gói cũ', 'no_laptop', 30, 900000, now())`,
    [PLAN, OLD_PLAN, ORG_P],
  );
}

interface PriceSlot {
  timeSlotId: string;
  name: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  prices: { laptop: number | null; no_laptop: number | null };
}

describe('Phân hệ C: bảng giá và gói tháng (e2e)', () => {
  let app: INestApplication;
  let db: Client;
  const token: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const as = (userId: string) => ({ Authorization: `Bearer ${token[userId]}` });
  const priceTable = (userId: string, branchId = BRANCH_P1) =>
    api().get(`/branches/${branchId}/price-table`).set(as(userId));
  const sell = (userId: string, body: object, branchId = BRANCH_P1) =>
    api().post(`/branches/${branchId}/memberships`).set(as(userId)).send(body);
  /** Ngày hôm nay theo giờ Việt Nam, cộng `days`. */
  const vnDay = async (days = 0) =>
    (
      await db.query<{ d: string }>(
        `SELECT to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + $1::int, 'YYYY-MM-DD') AS d`,
        [days],
      )
    ).rows[0].d;

  beforeAll(async () => {
    db = new Client({ connectionString: assertLocalDatabase(process.env.DIRECT_URL) });
    await db.connect();
    await removeTestData(db);
    await insertTestData(db);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const tokens = app.get(TokenService);
    for (const [userId, org] of [
      [STAFF_P1, ORG_P],
      [MANAGER_P1, ORG_P],
      [MANAGER_P2, ORG_P],
      [STAFF_P2, ORG_P],
      [OWNER_Q, ORG_Q],
      [STAFF_Q, ORG_Q],
      [CUST, ORG_P],
    ]) {
      const issued = await tokens.issue(userId, { method: 'password', claims: { [ORGANIZATION_CLAIM]: org } });
      token[userId] = issued.accessToken;
    }
  });

  beforeEach(async () => {
    await deleteSessionsAndBilling(db, TEST_ORGS);
  });

  afterAll(async () => {
    await app?.close();
    if (db) {
      await removeTestData(db);
      await db.end();
    }
  });

  describe('bảng giá', () => {
    afterEach(async () => {
      // Trả bảng giá về mặc định cho test sau (xóa phiên trước: các đoạn tính tiền tham chiếu khung giờ).
      await deleteSessionsAndBilling(db, [ORG_P]);
      await deletePricing(db, [ORG_P]);
      await insertStandardPricing(db, [BRANCH_P1, BRANCH_P2]);
      await db.query(
        `INSERT INTO membership_plans (id, organization_id, name, seating_type, duration_days, price, deleted_at) VALUES
           ($1, $3, 'Gói tháng', 'laptop', 30, 500000, NULL), ($2, $3, 'Gói cũ', 'no_laptop', 30, 900000, now())`,
        [PLAN, OLD_PLAN, ORG_P],
      );
    });

    it('xem bảng giá: 7 ngày × 2 khung, thứ Hai trước, giờ dạng HH:MM, có 24:00', async () => {
      const table: PriceSlot[] = (await priceTable(STAFF_P1).expect(200)).body;
      expect(table).toHaveLength(14);
      expect(table.slice(0, 2)).toMatchObject([
        { name: 'Giờ vắng', dayOfWeek: 1, startTime: '00:00', endTime: '16:00', prices: { laptop: 7000, no_laptop: 4000 } },
        { name: 'Giờ đông', dayOfWeek: 1, startTime: '16:00', endTime: '24:00', prices: { laptop: 9000, no_laptop: 5000 } },
      ]);
      expect(table.at(-1)).toMatchObject({ dayOfWeek: 7, endTime: '24:00' });
      // Khách đã đăng nhập cũng xem được bảng giá.
      await priceTable(CUST).expect(200);
    });

    const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
    const STANDARD_TABLE = [
      { name: 'Giờ vắng', startTime: '00:00', endTime: '16:00', days: ALL_DAYS, prices: { laptop: 7000, no_laptop: 4000 } },
      { name: 'Giờ đông', startTime: '16:00', endTime: '24:00', days: ALL_DAYS, prices: { laptop: 9000, no_laptop: 5000 } },
    ];
    const putTable = (userId: string, slots: object[], branchId = BRANCH_P1) =>
      api().put(`/branches/${branchId}/price-table`).set(as(userId)).send({ slots });

    it('quản lý thay cả bảng giá: khung cũ xóa mềm, check-out sau đó tính theo bảng mới', async () => {
      const before: PriceSlot[] = (await priceTable(MANAGER_P1).expect(200)).body;
      const updated: PriceSlot[] = (
        await putTable(MANAGER_P1, [
          { name: 'Ngày thường', startTime: '00:00', endTime: '24:00', days: [1, 2, 3, 4, 5], prices: { laptop: 8000, no_laptop: 4500 } },
          { name: 'Cuối tuần', startTime: '00:00', endTime: '24:00', days: [6, 7], prices: { laptop: 10000, no_laptop: 6000 } },
        ]).expect(200)
      ).body;
      expect(updated).toHaveLength(7);
      expect(updated[0]).toMatchObject({ name: 'Ngày thường', dayOfWeek: 1, startTime: '00:00', endTime: '24:00', prices: { laptop: 8000, no_laptop: 4500 } });
      expect(updated[6]).toMatchObject({ name: 'Cuối tuần', dayOfWeek: 7, prices: { laptop: 10000, no_laptop: 6000 } });
      expect((await priceTable(STAFF_P1)).body).toEqual(updated);

      const old = await db.query(
        'SELECT count(*)::int AS n FROM time_slots WHERE id = ANY($1) AND deleted_at IS NOT NULL',
        [before.map((s) => s.timeSlotId)],
      );
      expect(old.rows[0].n).toBe(before.length);

      // Thứ Ba 01/12/2026 10:00–11:00, có laptop: 8.000đ.
      const opened = (
        await api()
          .post(`/branches/${BRANCH_P1}/seat-sessions`)
          .set(as(STAFF_P1))
          .send({ seatingType: 'laptop', memberCode: 'E2EP-C' })
          .expect(201)
      ).body;
      await db.query('UPDATE seat_sessions SET started_at = $2 WHERE id = $1', [opened.id, '2026-12-01T10:00:00+07:00']);
      const closed = await api()
        .post(`/seat-sessions/${opened.id}/manual-close`)
        .set(as(STAFF_P1))
        .send({ reason: 'Test bảng giá mới', endedAt: '2026-12-01T11:00:00+07:00' })
        .expect(200);
      expect(closed.body.invoice.seatAmount).toBe(8000);

      // Thay lại lần nữa vẫn được (đoạn phiên vừa tính trỏ tới khung đã xóa mềm).
      await putTable(MANAGER_P1, STANDARD_TABLE).expect(200);
      expect((await priceTable(MANAGER_P1)).body).toHaveLength(14);
    });

    it('quản lý tạo bảng giá cho chi nhánh chưa có khung giờ nào', async () => {
      await db.query('DELETE FROM price_rules WHERE branch_id = $1', [BRANCH_P1]);
      await db.query('DELETE FROM time_slots WHERE branch_id = $1', [BRANCH_P1]);
      expect((await priceTable(MANAGER_P1)).body).toEqual([]);
      expect((await putTable(MANAGER_P1, STANDARD_TABLE).expect(200)).body).toHaveLength(14);
    });

    it('từ chối bảng hở giờ / chồng giờ / dữ liệu sai; bảng cũ giữ nguyên', async () => {
      const gap = await putTable(MANAGER_P1, [{ ...STANDARD_TABLE[0] }, { ...STANDARD_TABLE[1], endTime: '23:00' }]).expect(400);
      expect(gap.body.message).toBe('Bảng giá phải phủ kín 00:00–24:00 mỗi ngày. Mọi ngày: còn hở 23:00–24:00.');
      const overlap = await putTable(MANAGER_P1, [{ ...STANDARD_TABLE[0], endTime: '17:00' }, STANDARD_TABLE[1]]).expect(400);
      expect(overlap.body.message).toContain('"Giờ vắng" và "Giờ đông" chồng nhau 16:00–17:00');
      await putTable(MANAGER_P1, [{ ...STANDARD_TABLE[0], prices: { laptop: -1, no_laptop: 0 } }, STANDARD_TABLE[1]]).expect(400);
      await putTable(MANAGER_P1, []).expect(400);

      const table: PriceSlot[] = (await priceTable(MANAGER_P1)).body;
      expect(table).toHaveLength(14);
      expect(table[0].prices).toEqual({ laptop: 7000, no_laptop: 4000 });
    });

    it('phân quyền thay bảng giá: nhân viên, khách, quản lý chi nhánh khác bị chặn; tổ chức khác không thấy', async () => {
      for (const userId of [STAFF_P1, CUST, MANAGER_P2]) {
        await putTable(userId, STANDARD_TABLE).expect(403);
      }
      // Chủ chuỗi tổ chức khác: guard cho qua (toàn chuỗi), RLS không thấy chi nhánh.
      await putTable(OWNER_Q, STANDARD_TABLE).expect(404);
      await priceTable(OWNER_Q).expect(404);
      await api().put(`/branches/${BRANCH_P1}/price-table`).send({ slots: STANDARD_TABLE }).expect(401);
      const rows = await db.query('SELECT count(*)::int AS n FROM time_slots WHERE branch_id = $1', [BRANCH_P1]);
      expect(rows.rows[0].n).toBe(14);
    });
  });

  describe('gói tháng', () => {
    it('danh mục chỉ có gói đang bán', async () => {
      const plans = (await api().get('/membership-plans').set(as(CUST)).expect(200)).body;
      expect(plans).toEqual([{ id: PLAN, name: 'Gói tháng', durationDays: 30, price: 500000 }]);
    });

    it('bán gói tiền mặt: gói bắt đầu hôm nay, hóa đơn đã thu; check-in sau đó được gói phủ', async () => {
      const sold = (await sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'cash' }).expect(201)).body;
      expect(sold.membership).toMatchObject({
        planName: 'Gói tháng',
        startsOn: await vnDay(0),
        endsOn: await vnDay(29),
        status: 'active',
        activeToday: true,
      });
      expect(sold.invoice).toMatchObject({
        status: 'paid',
        branchId: BRANCH_P1,
        membershipId: sold.membership.id,
        seatSessionId: null,
        seatAmount: 0,
        orderAmount: 0,
        totalAmount: 500000,
        customer: { id: CUST },
        payments: [{ method: 'cash', amount: 500000, status: 'confirmed', transferReference: null }],
      });
      expect(sold.invoice.code).toMatch(/^HD-\d{6}-[2-9A-Z]{6}$/);

      const opened = (
        await api()
          .post(`/branches/${BRANCH_P1}/seat-sessions`)
          .set(as(STAFF_P1))
          .send({ seatingType: 'no_laptop', memberCode: 'E2EP-C' })
          .expect(201)
      ).body;
      expect(opened.membership).toEqual({ id: sold.membership.id, endsOn: sold.membership.endsOn });
      const closed = await api().post(`/seat-sessions/${opened.id}/check-out`).set(as(STAFF_P1)).expect(200);
      expect(closed.body.invoice).toMatchObject({ status: 'paid', seatAmount: 0 });
    });

    it('bán gói chuyển khoản: nội dung chuyển khoản là mã hóa đơn bỏ dấu gạch', async () => {
      const sold = (await sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'bank_transfer' }).expect(201)).body;
      expect(sold.invoice.payments).toMatchObject([
        { method: 'bank_transfer', transferReference: sold.invoice.code.replaceAll('-', '') },
      ]);
    });

    it('bán gói bằng VietQR: tạo mã trước (chưa ghi DB), nhận tiền rồi bán với đúng mã hóa đơn đó', async () => {
      const quote = (
        await api()
          .post(`/branches/${BRANCH_P1}/memberships/vietqr`)
          .set(as(STAFF_P1))
          .send({ customerId: CUST, planId: PLAN })
          .expect(200)
      ).body;
      expect(quote.invoiceCode).toMatch(/^HD-\d{6}-[2-9A-Z]{6}$/);
      const reference = quote.invoiceCode.replaceAll('-', '');
      expect(quote.vietqr).toMatchObject({ amount: 500000, transferContent: reference });
      expect(quote.vietqr.qrUrl).toContain(`amount=500000&addInfo=${reference}`);
      const { rows } = await db.query('SELECT count(*)::int AS n FROM memberships WHERE customer_id = $1', [CUST]);
      expect(rows[0].n).toBe(0);

      // Mã hóa đơn của VietQR chỉ đi với chuyển khoản.
      await sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'cash', invoiceCode: quote.invoiceCode }).expect(400);
      await sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'bank_transfer', invoiceCode: 'HD-1' }).expect(400);

      const sold = (
        await sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'bank_transfer', invoiceCode: quote.invoiceCode }).expect(201)
      ).body;
      expect(sold.invoice).toMatchObject({
        code: quote.invoiceCode,
        status: 'paid',
        payments: [{ method: 'bank_transfer', amount: 500000, status: 'confirmed', transferReference: reference }],
      });
      // Đã có gói: không tạo mã VietQR mới.
      await api()
        .post(`/branches/${BRANCH_P1}/memberships/vietqr`)
        .set(as(STAFF_P1))
        .send({ customerId: CUST, planId: PLAN })
        .expect(409);
      await api()
        .post(`/branches/${BRANCH_P1}/memberships/vietqr`)
        .set(as(CUST))
        .send({ customerId: CUST, planId: PLAN })
        .expect(403);
    });

    it('khách đang có gói (kể cả hết hạn hôm nay) thì không bán thêm; gói hết hạn hôm qua thì bán được', async () => {
      await sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'cash' }).expect(201);
      const again = await sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'cash' }).expect(409);
      const [y, m, d] = (await vnDay(29)).split('-');
      expect(again.body.message).toBe(`Khách đang có gói đến hết ngày ${d}/${m}/${y}.`);

      await db.query(
        `UPDATE memberships SET starts_on = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 29,
                                ends_on = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
         WHERE customer_id = $1`,
        [CUST],
      );
      await sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'cash' }).expect(409);

      await db.query(`UPDATE memberships SET starts_on = starts_on - 1, ends_on = ends_on - 1 WHERE customer_id = $1`, [CUST]);
      await sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'cash' }).expect(201);
    });

    it('hai quầy bán cùng lúc cho một khách: chỉ một gói được bán', async () => {
      const results = await Promise.all([
        sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'cash' }),
        sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'cash' }),
        sell(MANAGER_P2, { customerId: CUST, planId: PLAN, method: 'cash' }, BRANCH_P2),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409, 409]);
      const { rows } = await db.query('SELECT count(*)::int AS n FROM memberships WHERE customer_id = $1', [CUST]);
      expect(rows[0].n).toBe(1);
    });

    it('khách vãng lai không mua được; gói ngừng bán hoặc không có: 404', async () => {
      const guest = await sell(STAFF_P1, { customerId: GUEST, planId: PLAN, method: 'cash' }).expect(409);
      expect(guest.body.message).toBe('Khách vãng lai không mua được gói. Hãy tạo tài khoản khách trước.');
      await sell(STAFF_P1, { customerId: CUST, planId: OLD_PLAN, method: 'cash' }).expect(404);
      await sell(STAFF_P1, { customerId: CUST, planId: CUST, method: 'cash' }).expect(404);
      await sell(STAFF_P1, { customerId: PLAN, planId: PLAN, method: 'cash' }).expect(404);
      const { rows } = await db.query('SELECT count(*)::int AS n FROM invoices WHERE organization_id = $1', [ORG_P]);
      expect(rows[0].n).toBe(0);
    });

    it('xem gói: khách xem của mình, nhân viên xem của khách; khách không xem được của người khác', async () => {
      const sold = (await sell(STAFF_P1, { customerId: CUST, planId: PLAN, method: 'cash' }).expect(201)).body;
      const mine = (await api().get('/memberships/me').set(as(CUST)).expect(200)).body;
      expect(mine).toEqual([sold.membership]);
      const byStaff = (await api().get(`/customers/${CUST}/memberships`).set(as(STAFF_P2)).expect(200)).body;
      expect(byStaff).toEqual([sold.membership]);

      await api().get(`/customers/${CUST}/memberships`).set(as(CUST)).expect(403);
      // Nhân viên chưa mua gói: danh sách rỗng.
      expect((await api().get('/memberships/me').set(as(STAFF_P1)).expect(200)).body).toEqual([]);
      // Tổ chức khác: RLS không thấy gói.
      expect((await api().get(`/customers/${CUST}/memberships`).set(as(STAFF_Q)).expect(200)).body).toEqual([]);
    });

    it('phân quyền bán gói: nhân viên chi nhánh khác, khách, tổ chức khác bị chặn', async () => {
      const body = { customerId: CUST, planId: PLAN, method: 'cash' };
      await sell(STAFF_P2, body).expect(403);
      await sell(CUST, body).expect(403);
      await sell(STAFF_Q, body).expect(403);
      // Chủ chuỗi tổ chức khác: guard cho qua, RLS không thấy chi nhánh.
      await sell(OWNER_Q, body).expect(404);
      await api().post(`/branches/${BRANCH_P1}/memberships`).send(body).expect(401);
      const { rows } = await db.query('SELECT count(*)::int AS n FROM memberships WHERE customer_id = $1', [CUST]);
      expect(rows[0].n).toBe(0);
    });
  });
});
