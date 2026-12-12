/**
 * Test tích hợp phân hệ C (tính tiền khi check-out) trên PostgreSQL thật, app chạy bằng role basement_app
 * nên RLS có hiệu lực. Dữ liệu nằm trong hai tổ chức riêng (B và X), tạo bằng DIRECT_URL và xóa khi xong.
 *
 * Kiểm tra: tách đoạn và lập hóa đơn khi check-out/đóng thủ công, gói tháng, thu tiền mặt/chuyển khoản,
 * thiếu bảng giá, phân quyền theo vai trò và chi nhánh, cô lập tổ chức.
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

const ORG_B = '00000000-0000-4000-a000-0000000000d1';
const ORG_X = '00000000-0000-4000-a000-0000000000d2';
const BRANCH_B1 = '00000000-0000-4000-b000-0000000000d1';
const BRANCH_B2 = '00000000-0000-4000-b000-0000000000d2';
const BRANCH_B3 = '00000000-0000-4000-b000-0000000000d3'; // chưa có bảng giá
const BRANCH_X1 = '00000000-0000-4000-b000-0000000000d4';
const STAFF_B1 = '00000000-0000-4000-c000-0000000000d1';
const STAFF_B2 = '00000000-0000-4000-c000-0000000000d2';
const STAFF_X = '00000000-0000-4000-c000-0000000000d3';
const OWNER_B = '00000000-0000-4000-c000-0000000000d4';
const CUST = '00000000-0000-4000-c000-0000000000d5'; // mã E2EB-C
const CUST_MEM = '00000000-0000-4000-c000-0000000000d6'; // mã E2EB-M, dùng cho gói tháng
const PLAN_B = '00000000-0000-4000-d000-0000000000d1';

const TEST_ORGS = [ORG_B, ORG_X];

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
    `INSERT INTO organizations (id, name, slug) VALUES ($1, 'E2E Billing B', 'e2e-bill-b'), ($2, 'E2E Billing X', 'e2e-bill-x')`,
    [ORG_B, ORG_X],
  );
  await db.query(
    `INSERT INTO branches (id, organization_id, code, name, capacity) VALUES
       ($1, $5, 'BL1', 'Billing Một', 10), ($2, $5, 'BL2', 'Billing Hai', 10),
       ($3, $5, 'BL3', 'Billing Chưa Giá', 10), ($4, $6, 'BLX', 'Billing Khác', 10)`,
    [BRANCH_B1, BRANCH_B2, BRANCH_B3, BRANCH_X1, ORG_B, ORG_X],
  );
  await db.query(
    `INSERT INTO users (id, organization_id, full_name, email, password_hash, member_code) VALUES
       ($1, $7, 'NV B1', 'bill.b1@test.local', '!e2e', 'E2EB-S1'),
       ($2, $7, 'NV B2', 'bill.b2@test.local', '!e2e', 'E2EB-S2'),
       ($3, $8, 'NV X', 'bill.x@test.local', '!e2e', 'E2EB-SX'),
       ($4, $7, 'Chủ B', 'bill.owner@test.local', '!e2e', 'E2EB-O'),
       ($5, $7, 'Khách C', 'bill.c@test.local', '!e2e', 'E2EB-C'),
       ($6, $7, 'Khách có gói', 'bill.m@test.local', '!e2e', 'E2EB-M')`,
    [STAFF_B1, STAFF_B2, STAFF_X, OWNER_B, CUST, CUST_MEM, ORG_B, ORG_X],
  );
  await db.query(
    `INSERT INTO user_roles (organization_id, user_id, branch_id, role) VALUES
       ($1, $3, $9, 'staff'), ($1, $4, $10, 'staff'), ($2, $5, $11, 'staff'), ($1, $6, NULL, 'owner'),
       ($1, $7, NULL, 'customer'), ($1, $8, NULL, 'customer')`,
    [ORG_B, ORG_X, STAFF_B1, STAFF_B2, STAFF_X, OWNER_B, CUST, CUST_MEM, BRANCH_B1, BRANCH_B2, BRANCH_X1],
  );
  await insertStandardPricing(db, [BRANCH_B1, BRANCH_B2, BRANCH_X1]);
  await db.query(
    `INSERT INTO membership_plans (id, organization_id, name, seating_type, duration_days, price)
     VALUES ($1, $2, 'Gói tháng', 'laptop', 30, 500000)`,
    [PLAN_B, ORG_B],
  );
}

/** Thêm gói cho khách; ngày tính theo giờ Việt Nam, lệch so với hôm nay `fromDays`…`toDays`. */
async function insertMembership(
  db: Client,
  customerId: string,
  fromDays: number,
  toDays: number,
  status: 'active' | 'cancelled' = 'active',
) {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO memberships (organization_id, customer_id, plan_id, seating_type, starts_on, ends_on, status,
                              cancelled_by, cancel_reason)
     VALUES ($1, $2, $3, 'no_laptop',
             (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + $4::int,
             (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + $5::int,
             $6::membership_status, $7::uuid, $8::text)
     RETURNING id`,
    [
      ORG_B,
      customerId,
      PLAN_B,
      fromDays,
      toDays,
      status,
      status === 'cancelled' ? OWNER_B : null,
      status === 'cancelled' ? 'Test hủy' : null,
    ],
  );
  return rows[0].id;
}

interface Segment {
  timeSlotName: string;
  startedAt: string;
  endedAt: string;
  pricePerHour: number;
  amount: number;
  isCoveredByMembership: boolean;
}

describe('Phân hệ C: tính tiền khi check-out (e2e)', () => {
  let app: INestApplication;
  let db: Client;
  const token: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const as = (userId: string) => ({ Authorization: `Bearer ${token[userId]}` });
  const checkIn = (userId: string, branchId: string, body: object) =>
    api().post(`/branches/${branchId}/seat-sessions`).set(as(userId)).send(body).expect(201);
  /** Lùi giờ vào của phiên (superuser) để phiên có thời lượng. */
  const backdate = (sessionId: string, startedAt: string) =>
    db.query('UPDATE seat_sessions SET started_at = $2 WHERE id = $1', [sessionId, startedAt]);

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
      [STAFF_B1, ORG_B],
      [STAFF_B2, ORG_B],
      [STAFF_X, ORG_X],
      [OWNER_B, ORG_B],
      [CUST, ORG_B],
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

  /** Mở phiên rồi đóng thủ công với giờ vào/ra cố định (giờ Việt Nam) để số tiền xác định được. */
  async function closedSession(seatingType: 'laptop' | 'no_laptop', startedAt: string, endedAt: string) {
    const opened = (await checkIn(STAFF_B1, BRANCH_B1, { seatingType, memberCode: 'E2EB-C' })).body;
    await backdate(opened.id, startedAt);
    const closed = await api()
      .post(`/seat-sessions/${opened.id}/manual-close`)
      .set(as(STAFF_B1))
      .send({ reason: 'Khách quên check-out', endedAt })
      .expect(200);
    return closed.body;
  }

  it('check-out lập hóa đơn chưa thu: các đoạn liền nhau, tiền làm tròn lên 1.000đ', async () => {
    const opened = (await checkIn(STAFF_B1, BRANCH_B1, { seatingType: 'laptop', memberCode: 'E2EB-C' })).body;
    expect(opened.membership).toBeNull();
    await db.query(`UPDATE seat_sessions SET started_at = started_at - interval '2 hours' WHERE id = $1`, [opened.id]);

    const closed = (await api().post(`/seat-sessions/${opened.id}/check-out`).set(as(STAFF_B1)).expect(200)).body;
    const invoice = closed.invoice;
    expect(invoice).toMatchObject({
      status: 'unpaid',
      branchId: BRANCH_B1,
      seatSessionId: opened.id,
      orderAmount: 0,
      paidAt: null,
      payments: [],
      customer: { id: CUST, memberCode: 'E2EB-C' },
    });
    expect(invoice.code).toMatch(/^HD-\d{6}-[2-9A-Z]{6}$/);
    expect(invoice.totalAmount).toBe(invoice.seatAmount);
    expect(invoice.seatAmount % 1000).toBe(0);
    // 2 giờ, giá 7.000–9.000đ/giờ (tùy giờ chạy test), cộng vài mili giây làm tròn lên.
    expect(invoice.seatAmount).toBeGreaterThanOrEqual(15000);
    expect(invoice.seatAmount).toBeLessThanOrEqual(19000);

    const segments: Segment[] = invoice.seatSession.segments;
    expect(segments[0].startedAt).toBe(invoice.seatSession.startedAt);
    expect(segments.at(-1)!.endedAt).toBe(closed.endedAt);
    for (let i = 1; i < segments.length; i++) {
      expect(segments[i].startedAt).toBe(segments[i - 1].endedAt);
    }
    const { rows } = await db.query('SELECT count(*)::int AS n FROM seat_session_segments WHERE seat_session_id = $1', [
      opened.id,
    ]);
    expect(rows[0].n).toBe(segments.length);
  });

  it('đóng thủ công: tính đến giờ rời ước tính, tách tại ranh giới khung giờ và nửa đêm', async () => {
    // Thứ Hai 30/11 15:00 → thứ Ba 01/12 01:00, không laptop:
    // vắng 1 giờ × 4.000 + đông 8 giờ × 5.000 + vắng 1 giờ × 4.000 = 48.000đ
    const closed = await closedSession('no_laptop', '2026-11-30T15:00:00+07:00', '2026-12-01T01:00:00+07:00');
    expect(closed).toMatchObject({ status: 'closed', closeType: 'manual' });
    expect(closed.invoice).toMatchObject({ status: 'unpaid', seatAmount: 48000, totalAmount: 48000 });
    expect(
      (closed.invoice.seatSession.segments as Segment[]).map((s) => [s.timeSlotName, s.startedAt, s.endedAt, s.amount]),
    ).toEqual([
      ['Giờ vắng', '2026-11-30T08:00:00.000Z', '2026-11-30T09:00:00.000Z', 4000],
      ['Giờ đông', '2026-11-30T09:00:00.000Z', '2026-11-30T17:00:00.000Z', 40000],
      ['Giờ vắng', '2026-11-30T17:00:00.000Z', '2026-11-30T18:00:00.000Z', 4000],
    ]);
  });

  it('thu tiền mặt: hóa đơn chuyển đã thu, thu lần hai báo 409', async () => {
    const { invoice } = await closedSession('laptop', '2026-12-01T10:00:00+07:00', '2026-12-01T10:20:00+07:00');
    // 20 phút × 7.000đ/giờ = 2.334đ → 3.000đ
    expect(invoice.seatAmount).toBe(3000);

    const unpaid = await api().get(`/branches/${BRANCH_B1}/invoices/unpaid`).set(as(STAFF_B1)).expect(200);
    expect(unpaid.body.map((i: { id: string }) => i.id)).toEqual([invoice.id]);

    const paid = (
      await api().post(`/invoices/${invoice.id}/payments`).set(as(STAFF_B1)).send({ method: 'cash' }).expect(200)
    ).body;
    expect(paid.status).toBe('paid');
    expect(paid.paidAt).not.toBeNull();
    expect(paid.payments).toMatchObject([{ method: 'cash', amount: 3000, status: 'confirmed', transferReference: null }]);
    const { rows } = await db.query('SELECT created_by, confirmed_by FROM payments WHERE invoice_id = $1', [invoice.id]);
    expect(rows).toEqual([{ created_by: STAFF_B1, confirmed_by: STAFF_B1 }]);

    const again = await api().post(`/invoices/${invoice.id}/payments`).set(as(STAFF_B1)).send({ method: 'cash' }).expect(409);
    expect(again.body.message).toBe('Hóa đơn đã được thanh toán.');
    expect((await api().get(`/branches/${BRANCH_B1}/invoices/unpaid`).set(as(STAFF_B1))).body).toEqual([]);
  });

  it('chuyển khoản: nội dung chuyển khoản là mã hóa đơn bỏ dấu gạch', async () => {
    const { invoice } = await closedSession('laptop', '2026-12-01T10:00:00+07:00', '2026-12-01T11:00:00+07:00');
    expect(invoice.transferReference).toBe(invoice.code.replaceAll('-', ''));
    const paid = (
      await api().post(`/invoices/${invoice.id}/payments`).set(as(STAFF_B1)).send({ method: 'bank_transfer' }).expect(200)
    ).body;
    expect(paid.payments).toMatchObject([
      { method: 'bank_transfer', amount: 7000, status: 'confirmed', transferReference: invoice.transferReference },
    ]);
  });

  it('hai quầy cùng xác nhận một hóa đơn: chỉ một lần thu', async () => {
    const { invoice } = await closedSession('laptop', '2026-12-01T10:00:00+07:00', '2026-12-01T11:00:00+07:00');
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        api().post(`/invoices/${invoice.id}/payments`).set(as(STAFF_B1)).send({ method: 'cash' }),
      ),
    );
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409, 409, 409]);
    const { rows } = await db.query('SELECT count(*)::int AS n FROM payments WHERE invoice_id = $1', [invoice.id]);
    expect(rows[0].n).toBe(1);
  });

  it('VietQR: tạo mã giữ lần chuyển khoản chờ, gọi lại trả đúng mã, xác nhận dùng lại lần chờ đó', async () => {
    const { invoice } = await closedSession('laptop', '2026-12-01T10:00:00+07:00', '2026-12-01T11:00:00+07:00');
    const first = (await api().post(`/invoices/${invoice.id}/vietqr`).set(as(STAFF_B1)).expect(200)).body;
    const reference = invoice.code.replaceAll('-', '');
    expect(first.vietqr).toMatchObject({ amount: 7000, transferContent: reference });
    expect(first.vietqr.qrUrl).toMatch(/^https:\/\/img\.vietqr\.io\/image\/.+\.png\?amount=7000&addInfo=/);
    expect(first.vietqr.qrUrl).toContain(`addInfo=${reference}`);
    expect(first.invoice).toMatchObject({
      status: 'unpaid',
      payments: [{ method: 'bank_transfer', amount: 7000, status: 'pending', transferReference: reference }],
    });

    const again = (await api().post(`/invoices/${invoice.id}/vietqr`).set(as(STAFF_B1)).expect(200)).body;
    expect(again.vietqr.transferContent).toBe(reference);

    const paid = (
      await api().post(`/invoices/${invoice.id}/payments`).set(as(STAFF_B1)).send({ method: 'bank_transfer' }).expect(200)
    ).body;
    expect(paid.status).toBe('paid');
    expect(paid.payments).toMatchObject([
      { method: 'bank_transfer', amount: 7000, status: 'confirmed', transferReference: reference },
    ]);
    const { rows } = await db.query('SELECT count(*)::int AS n FROM payments WHERE invoice_id = $1', [invoice.id]);
    expect(rows[0].n).toBe(1);
    await api().post(`/invoices/${invoice.id}/vietqr`).set(as(STAFF_B1)).expect(409);
  });

  it('đã tạo VietQR nhưng khách trả tiền mặt: hủy lần chuyển khoản chờ, ghi tiền mặt', async () => {
    const { invoice } = await closedSession('laptop', '2026-12-01T10:00:00+07:00', '2026-12-01T11:00:00+07:00');
    await api().post(`/invoices/${invoice.id}/vietqr`).set(as(STAFF_B1)).expect(200);
    const paid = (
      await api().post(`/invoices/${invoice.id}/payments`).set(as(STAFF_B1)).send({ method: 'cash' }).expect(200)
    ).body;
    expect(paid.payments).toMatchObject([
      { method: 'bank_transfer', status: 'cancelled' },
      { method: 'cash', amount: 7000, status: 'confirmed', transferReference: null },
    ]);
    const { rows } = await db.query(
      `SELECT cancelled_by, cancel_reason FROM payments WHERE invoice_id = $1 AND status = 'cancelled'`,
      [invoice.id],
    );
    expect(rows).toEqual([{ cancelled_by: STAFF_B1, cancel_reason: 'Khách trả tiền mặt.' }]);
  });

  it('đơn canteen của phiên chưa trả: cảnh báo ở phiên và hóa đơn; hóa đơn canteen không thu ở quầy check-in', async () => {
    const opened = (await checkIn(STAFF_B1, BRANCH_B1, { seatingType: 'laptop', memberCode: 'E2EB-C' })).body;
    expect(opened.unpaidOrders).toEqual({ count: 0, amount: 0 });
    const order = await db.query(
      `INSERT INTO orders (organization_id, branch_id, seat_session_id, customer_id, status, created_by)
       VALUES ($1, $2, $3, $4, 'open', $5) RETURNING id`,
      [ORG_B, BRANCH_B1, opened.id, CUST, STAFF_B1],
    );
    const orderInvoice = await db.query(
      `INSERT INTO invoices (organization_id, branch_id, customer_id, order_id, code, order_amount, total_amount, created_by)
       VALUES ($1, $2, $3, $4, 'HD-E2E-CANTEEN1', 45000, 45000, $5) RETURNING id`,
      [ORG_B, BRANCH_B1, CUST, order.rows[0].id, STAFF_B1],
    );

    const active = (await api().get(`/branches/${BRANCH_B1}/seat-sessions/active`).set(as(STAFF_B1)).expect(200)).body;
    expect(active[0].unpaidOrders).toEqual({ count: 1, amount: 45000 });

    const closed = (await api().post(`/seat-sessions/${opened.id}/check-out`).set(as(STAFF_B1)).expect(200)).body;
    expect(closed.invoice.seatSession.unpaidOrders).toEqual({ count: 1, amount: 45000 });

    const unpaid = (await api().get(`/branches/${BRANCH_B1}/invoices/unpaid`).set(as(STAFF_B1)).expect(200)).body;
    expect(unpaid.map((i: { id: string }) => i.id)).toEqual([closed.invoice.id]);

    const canteenId = orderInvoice.rows[0].id;
    const refused = await api().post(`/invoices/${canteenId}/payments`).set(as(STAFF_B1)).send({ method: 'cash' }).expect(400);
    expect(refused.body.message).toBe('Hóa đơn canteen thu ở Quầy bán hàng.');
    await api().post(`/invoices/${canteenId}/vietqr`).set(as(STAFF_B1)).expect(400);
  });

  it('phương thức thu tiền sai: 400', async () => {
    const { invoice } = await closedSession('laptop', '2026-12-01T10:00:00+07:00', '2026-12-01T11:00:00+07:00');
    await api().post(`/invoices/${invoice.id}/payments`).set(as(STAFF_B1)).send({ method: 'card' }).expect(400);
    await api().post(`/invoices/${invoice.id}/payments`).set(as(STAFF_B1)).send({}).expect(400);
  });

  describe('gói tháng', () => {
    it('gói còn hạn: check-in gắn gói (dù khác hình thức ngồi), check-out hóa đơn 0đ đã thu, không có payment', async () => {
      const membershipId = await insertMembership(db, CUST_MEM, -1, 28);
      const opened = (await checkIn(STAFF_B1, BRANCH_B1, { seatingType: 'laptop', memberCode: 'E2EB-M' })).body;
      expect(opened.membership).toMatchObject({ id: membershipId });
      expect(opened.membership.endsOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      await db.query(`UPDATE seat_sessions SET started_at = started_at - interval '3 hours' WHERE id = $1`, [opened.id]);
      const { invoice } = (await api().post(`/seat-sessions/${opened.id}/check-out`).set(as(STAFF_B1)).expect(200)).body;
      expect(invoice).toMatchObject({ status: 'paid', seatAmount: 0, totalAmount: 0, payments: [] });
      expect(invoice.paidAt).not.toBeNull();
      for (const segment of invoice.seatSession.segments as Segment[]) {
        expect(segment).toMatchObject({ isCoveredByMembership: true, amount: 0 });
        expect(segment.pricePerHour).toBeGreaterThan(0);
      }

      await api().post(`/invoices/${invoice.id}/payments`).set(as(STAFF_B1)).send({ method: 'cash' }).expect(409);
    });

    it('gói hết hạn hôm qua, gói chưa bắt đầu hoặc gói đã hủy: không gắn, tính tiền bình thường', async () => {
      await insertMembership(db, CUST_MEM, -30, -1);
      await insertMembership(db, CUST_MEM, 1, 30);
      await insertMembership(db, CUST_MEM, -1, 28, 'cancelled');
      const opened = (await checkIn(STAFF_B1, BRANCH_B1, { seatingType: 'laptop', memberCode: 'E2EB-M' })).body;
      expect(opened.membership).toBeNull();
      const { invoice } = (await api().post(`/seat-sessions/${opened.id}/check-out`).set(as(STAFF_B1)).expect(200)).body;
      expect(invoice.status).toBe('unpaid');
      expect(invoice.seatAmount).toBe(1000);
    });

    it('gói hết hạn ngày cuối vẫn còn hiệu lực trong ngày đó', async () => {
      await insertMembership(db, CUST_MEM, -29, 0);
      const opened = (await checkIn(STAFF_B1, BRANCH_B1, { seatingType: 'no_laptop', memberCode: 'E2EB-M' })).body;
      expect(opened.membership).not.toBeNull();
    });
  });

  it('hủy phiên: không tách đoạn, không lập hóa đơn', async () => {
    const opened = (await checkIn(STAFF_B1, BRANCH_B1, { seatingType: 'laptop', memberCode: 'E2EB-C' })).body;
    const voided = (
      await api().post(`/seat-sessions/${opened.id}/void`).set(as(STAFF_B1)).send({ reason: 'Mở nhầm khách' }).expect(200)
    ).body;
    expect(voided.invoice).toBeNull();
    const { rows } = await db.query(
      `SELECT (SELECT count(*) FROM invoices WHERE seat_session_id = $1)::int AS invoices,
              (SELECT count(*) FROM seat_session_segments WHERE seat_session_id = $1)::int AS segments`,
      [opened.id],
    );
    expect(rows[0]).toEqual({ invoices: 0, segments: 0 });
  });

  it('chi nhánh chưa có bảng giá: check-out báo 409, phiên vẫn mở, không có hóa đơn', async () => {
    const opened = (await checkIn(OWNER_B, BRANCH_B3, { seatingType: 'laptop', memberCode: 'E2EB-C' })).body;
    const res = await api().post(`/seat-sessions/${opened.id}/check-out`).set(as(OWNER_B)).expect(409);
    expect(res.body.message).toContain('Chưa cấu hình khung giờ');
    const { rows } = await db.query(
      `SELECT status, (SELECT count(*) FROM invoices WHERE seat_session_id = $1)::int AS invoices
       FROM seat_sessions WHERE id = $1`,
      [opened.id],
    );
    expect(rows[0]).toEqual({ status: 'active', invoices: 0 });
  });

  describe('phân quyền và cô lập dữ liệu', () => {
    let invoiceId: string;

    beforeEach(async () => {
      invoiceId = (await closedSession('laptop', '2026-12-01T10:00:00+07:00', '2026-12-01T11:00:00+07:00')).invoice.id;
    });

    it('nhân viên chi nhánh khác (cùng tổ chức): không xem, không thu tiền, không xem danh sách', async () => {
      await api().get(`/invoices/${invoiceId}`).set(as(STAFF_B2)).expect(404);
      await api().post(`/invoices/${invoiceId}/payments`).set(as(STAFF_B2)).send({ method: 'cash' }).expect(404);
      await api().post(`/invoices/${invoiceId}/vietqr`).set(as(STAFF_B2)).expect(404);
      await api().get(`/branches/${BRANCH_B1}/invoices/unpaid`).set(as(STAFF_B2)).expect(403);
    });

    it('nhân viên tổ chức khác: không thấy hóa đơn', async () => {
      await api().get(`/invoices/${invoiceId}`).set(as(STAFF_X)).expect(404);
      await api().post(`/invoices/${invoiceId}/payments`).set(as(STAFF_X)).send({ method: 'cash' }).expect(404);
      await api().post(`/invoices/${invoiceId}/vietqr`).set(as(STAFF_X)).expect(404);
      await api().get(`/branches/${BRANCH_B1}/invoices/unpaid`).set(as(STAFF_X)).expect(403);
    });

    it('khách hàng: bị chặn 403 ở mọi route hóa đơn, kể cả hóa đơn của chính mình', async () => {
      await api().get(`/invoices/${invoiceId}`).set(as(CUST)).expect(403);
      await api().post(`/invoices/${invoiceId}/payments`).set(as(CUST)).send({ method: 'cash' }).expect(403);
      await api().post(`/invoices/${invoiceId}/vietqr`).set(as(CUST)).expect(403);
      await api().get(`/branches/${BRANCH_B1}/invoices/unpaid`).set(as(CUST)).expect(403);
      const { rows } = await db.query('SELECT status FROM invoices WHERE id = $1', [invoiceId]);
      expect(rows[0].status).toBe('unpaid');
    });

    it('chủ chuỗi: xem và thu tiền được ở mọi chi nhánh', async () => {
      await api().get(`/branches/${BRANCH_B1}/invoices/unpaid`).set(as(OWNER_B)).expect(200);
      await api().get(`/invoices/${invoiceId}`).set(as(OWNER_B)).expect(200);
      await api().post(`/invoices/${invoiceId}/payments`).set(as(OWNER_B)).send({ method: 'cash' }).expect(200);
    });

    it('chưa đăng nhập: 401', async () => {
      await api().get(`/invoices/${invoiceId}`).expect(401);
      await api().post(`/invoices/${invoiceId}/payments`).send({ method: 'cash' }).expect(401);
      await api().post(`/invoices/${invoiceId}/vietqr`).expect(401);
    });
  });
});
