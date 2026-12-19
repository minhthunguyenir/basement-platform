/**
 * Test tích hợp phân hệ G: báo cáo doanh thu và công suất, trên PostgreSQL thật, app chạy bằng role basement_app
 * nên RLS có hiệu lực. Dữ liệu nằm trong hai tổ chức riêng (R và S), tạo bằng DIRECT_URL và xóa khi xong.
 *
 * Dữ liệu cố định trong quá khứ (02–03/11/2026, thứ Hai – thứ Ba, giờ VN) để kết quả không phụ thuộc ngày chạy.
 * Kiểm tra: tổng doanh thu theo loại/phương thức/ngày, bỏ hóa đơn hủy và phiên hủy, hóa đơn chưa thu, phiên
 * 23:30–00:30 tách sang hai ngày theo +07, quyền (nhân viên, quản lý chi nhánh khác, toàn chuỗi) và cô lập tổ chức.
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
import type { ReportOverview } from '../src/reports/reports.service';
import { deletePricing, deleteSessionsAndBilling } from './billing-fixtures';

const ORG_R = '00000000-0000-4000-a000-000000000091';
const ORG_S = '00000000-0000-4000-a000-000000000092';
const BRANCH_R1 = '00000000-0000-4000-b000-000000000091';
const BRANCH_R2 = '00000000-0000-4000-b000-000000000092';
const BRANCH_S1 = '00000000-0000-4000-b000-000000000093';
const OWNER_R = '00000000-0000-4000-c000-000000000091';
const MGR_R1 = '00000000-0000-4000-c000-000000000092';
const STAFF_R1 = '00000000-0000-4000-c000-000000000093';
const CUST_R = '00000000-0000-4000-c000-000000000094';
const OWNER_S = '00000000-0000-4000-c000-000000000095';
const PLAN_R = '00000000-0000-4000-d000-000000000091';
const MEMBERSHIP_R = '00000000-0000-4000-d000-000000000092';

const TEST_ORGS = [ORG_R, ORG_S];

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

/** Giờ VN (+07) → timestamptz, cho dễ đọc. */
const vn = (local: string) => `${local}+07:00`;

/** Phiên ngồi đã đóng bình thường. */
async function insertClosedSession(db: Client, org: string, branch: string, startedAt: string, endedAt: string, openedBy: string) {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO seat_sessions (organization_id, branch_id, customer_id, seating_type, status, started_at, ended_at,
                                closed_at, close_type, opened_by, closed_by)
     VALUES ($1, $2, $3, 'laptop', 'closed', $4, $5, $5, 'normal', $6, $6) RETURNING id`,
    [org, branch, org === ORG_R ? CUST_R : OWNER_S, vn(startedAt), vn(endedAt), openedBy],
  );
  return rows[0].id;
}

/** Hóa đơn phiên ngồi; `paidAt` null = chưa thu. Có `method` thì ghi lần thu `confirmed`. */
async function insertSeatInvoice(
  db: Client,
  org: string,
  branch: string,
  sessionId: string,
  code: string,
  amount: number,
  createdBy: string,
  paidAt: string | null,
  method?: 'cash' | 'bank_transfer',
) {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO invoices (organization_id, branch_id, customer_id, seat_session_id, code, seat_amount, total_amount,
                           status, paid_at, created_by, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, coalesce($8, now())) RETURNING id`,
    [org, branch, org === ORG_R ? CUST_R : OWNER_S, sessionId, code, amount, paidAt ? 'paid' : 'unpaid', paidAt && vn(paidAt), createdBy],
  );
  if (method && paidAt) {
    await insertPayment(db, org, branch, rows[0].id, code, amount, method, createdBy, paidAt);
  }
  return rows[0].id;
}

async function insertPayment(
  db: Client,
  org: string,
  branch: string,
  invoiceId: string,
  code: string,
  amount: number,
  method: 'cash' | 'bank_transfer',
  by: string,
  at: string,
) {
  await db.query(
    `INSERT INTO payments (organization_id, branch_id, invoice_id, method, amount, status, transfer_reference,
                           created_by, confirmed_by, confirmed_at)
     VALUES ($1, $2, $3, $4, $5, 'confirmed', $6, $7, $7, $8)`,
    [org, branch, invoiceId, method, amount, method === 'bank_transfer' ? code.replace(/-/g, '') : null, by, vn(at)],
  );
}

async function insertTestData(db: Client) {
  await db.query(
    `INSERT INTO organizations (id, name, slug) VALUES ($1, 'E2E Báo cáo R', 'e2e-rep-r'), ($2, 'E2E Báo cáo S', 'e2e-rep-s')`,
    [ORG_R, ORG_S],
  );
  await db.query(
    `INSERT INTO branches (id, organization_id, code, name, capacity) VALUES
       ($1, $4, 'R1', 'Báo cáo Một', 10), ($2, $4, 'R2', 'Báo cáo Hai', 20), ($3, $5, 'S1', 'Báo cáo Khác', 10)`,
    [BRANCH_R1, BRANCH_R2, BRANCH_S1, ORG_R, ORG_S],
  );
  await db.query(
    `INSERT INTO users (id, organization_id, full_name, email, password_hash, member_code) VALUES
       ($1, $6, 'Chủ R', 'rep.owner.r@test.local', '!e2e', 'E2EG-OR'),
       ($2, $6, 'QL R1', 'rep.mgr.r1@test.local', '!e2e', 'E2EG-MR1'),
       ($3, $6, 'NV R1', 'rep.staff.r1@test.local', '!e2e', 'E2EG-SR1'),
       ($4, $6, 'Khách R', 'rep.cust.r@test.local', '!e2e', 'E2EG-CR'),
       ($5, $7, 'Chủ S', 'rep.owner.s@test.local', '!e2e', 'E2EG-OS')`,
    [OWNER_R, MGR_R1, STAFF_R1, CUST_R, OWNER_S, ORG_R, ORG_S],
  );
  await db.query(
    `INSERT INTO user_roles (organization_id, user_id, branch_id, role) VALUES
       ($1, $3, NULL, 'owner'), ($1, $4, $8, 'branch_manager'), ($1, $5, $8, 'staff'), ($1, $6, NULL, 'customer'),
       ($2, $7, NULL, 'owner')`,
    [ORG_R, ORG_S, OWNER_R, MGR_R1, STAFF_R1, CUST_R, OWNER_S, BRANCH_R1],
  );

  // --- Chi nhánh R1 (sức chứa 10)
  // Phiên 23:30 thứ Hai – 00:30 thứ Ba, thu tiền mặt 00:30 thứ Ba (ngày 03/11).
  const overnight = await insertClosedSession(db, ORG_R, BRANCH_R1, '2026-11-02T23:30', '2026-11-03T00:30', STAFF_R1);
  await insertSeatInvoice(db, ORG_R, BRANCH_R1, overnight, 'E2EG-R1-01', 9000, STAFF_R1, '2026-11-03T00:30', 'cash');
  // Phiên 09:00–11:00 thứ Hai, chuyển khoản.
  const morning = await insertClosedSession(db, ORG_R, BRANCH_R1, '2026-11-02T09:00', '2026-11-02T11:00', STAFF_R1);
  await insertSeatInvoice(db, ORG_R, BRANCH_R1, morning, 'E2EG-R1-02', 14000, STAFF_R1, '2026-11-02T11:00', 'bank_transfer');
  // Phiên hủy 10:00–12:00: không tính công suất, không tính lượt.
  await db.query(
    `INSERT INTO seat_sessions (organization_id, branch_id, customer_id, seating_type, status, started_at, ended_at,
                                opened_by, voided_by, voided_at, void_reason)
     VALUES ($1, $2, $3, 'laptop', 'void', $4, $5, $6, $6, $5, 'Mở nhầm')`,
    [ORG_R, BRANCH_R1, CUST_R, vn('2026-11-02T10:00'), vn('2026-11-02T12:00'), STAFF_R1],
  );
  // Phiên 14:00–15:00 thứ Ba, hóa đơn chưa thu.
  const unpaid = await insertClosedSession(db, ORG_R, BRANCH_R1, '2026-11-03T14:00', '2026-11-03T15:00', STAFF_R1);
  await db.query(
    `INSERT INTO invoices (organization_id, branch_id, customer_id, seat_session_id, code, seat_amount, total_amount,
                           status, created_by, created_at)
     VALUES ($1, $2, $3, $4, 'E2EG-R1-03', 7000, 7000, 'unpaid', $5, $6)`,
    [ORG_R, BRANCH_R1, CUST_R, unpaid, STAFF_R1, vn('2026-11-03T15:00')],
  );
  // Gói tháng bán ở R1 lúc 15:00 thứ Hai, tiền mặt 500.000đ.
  await db.query(
    `INSERT INTO membership_plans (id, organization_id, name, seating_type, duration_days, price)
     VALUES ($1, $2, 'Gói tháng', 'laptop', 30, 500000)`,
    [PLAN_R, ORG_R],
  );
  await db.query(
    `INSERT INTO memberships (id, organization_id, customer_id, plan_id, seating_type, starts_on, ends_on, status)
     VALUES ($1, $2, $3, $4, 'laptop', '2026-11-02', '2026-12-01', 'active')`,
    [MEMBERSHIP_R, ORG_R, CUST_R, PLAN_R],
  );
  const { rows: memInv } = await db.query<{ id: string }>(
    `INSERT INTO invoices (organization_id, branch_id, customer_id, membership_id, code, total_amount, status, paid_at, created_by, created_at)
     VALUES ($1, $2, $3, $4, 'E2EG-R1-04', 500000, 'paid', $5, $6, $5) RETURNING id`,
    [ORG_R, BRANCH_R1, CUST_R, MEMBERSHIP_R, vn('2026-11-02T15:00'), STAFF_R1],
  );
  await insertPayment(db, ORG_R, BRANCH_R1, memInv[0].id, 'E2EG-R1-04', 500000, 'cash', STAFF_R1, '2026-11-02T15:00');
  // Đơn canteen lẻ 45.000đ, chuyển khoản 10:00 thứ Ba.
  const { rows: order } = await db.query<{ id: string }>(
    `INSERT INTO orders (organization_id, branch_id, status, created_by) VALUES ($1, $2, 'confirmed', $3) RETURNING id`,
    [ORG_R, BRANCH_R1, STAFF_R1],
  );
  const { rows: orderInv } = await db.query<{ id: string }>(
    `INSERT INTO invoices (organization_id, branch_id, order_id, code, order_amount, total_amount, status, paid_at, created_by, created_at)
     VALUES ($1, $2, $3, 'E2EG-R1-05', 45000, 45000, 'paid', $4, $5, $4) RETURNING id`,
    [ORG_R, BRANCH_R1, order[0].id, vn('2026-11-03T10:00'), STAFF_R1],
  );
  await insertPayment(db, ORG_R, BRANCH_R1, orderInv[0].id, 'E2EG-R1-05', 45000, 'bank_transfer', STAFF_R1, '2026-11-03T10:00');
  // Đơn canteen đã hủy 30.000đ: hóa đơn cancelled, không tính.
  const { rows: cancelled } = await db.query<{ id: string }>(
    `INSERT INTO orders (organization_id, branch_id, status, created_by, cancelled_by, cancel_reason)
     VALUES ($1, $2, 'cancelled', $3, $3, 'Khách đổi ý') RETURNING id`,
    [ORG_R, BRANCH_R1, STAFF_R1],
  );
  await db.query(
    `INSERT INTO invoices (organization_id, branch_id, order_id, code, order_amount, total_amount, status, created_by,
                           cancelled_by, cancel_reason, created_at)
     VALUES ($1, $2, $3, 'E2EG-R1-06', 30000, 30000, 'cancelled', $4, $4, 'Khách đổi ý', $5)`,
    [ORG_R, BRANCH_R1, cancelled[0].id, STAFF_R1, vn('2026-11-02T16:00')],
  );

  // --- Chi nhánh R2 (sức chứa 20): phiên 20:00–22:00 thứ Hai, tiền mặt 18.000đ.
  const r2 = await insertClosedSession(db, ORG_R, BRANCH_R2, '2026-11-02T20:00', '2026-11-02T22:00', OWNER_R);
  await insertSeatInvoice(db, ORG_R, BRANCH_R2, r2, 'E2EG-R2-01', 18000, OWNER_R, '2026-11-02T22:00', 'cash');

  // --- Tổ chức S: không được lẫn vào báo cáo của R.
  const s1 = await insertClosedSession(db, ORG_S, BRANCH_S1, '2026-11-02T12:00', '2026-11-02T18:00', OWNER_S);
  await insertSeatInvoice(db, ORG_S, BRANCH_S1, s1, 'E2EG-S1-01', 99000, OWNER_S, '2026-11-02T18:00', 'cash');
}

const RANGE = 'from=2026-11-02&to=2026-11-03';

describe('Phân hệ G: báo cáo (e2e)', () => {
  let app: INestApplication;
  let db: Client;
  const token: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const as = (userId: string) => ({ Authorization: `Bearer ${token[userId]}` });
  const branchReport = async (userId: string, branchId: string, query = RANGE) => {
    const res = await api().get(`/branches/${branchId}/reports/overview?${query}`).set(as(userId)).expect(200);
    return res.body as ReportOverview;
  };
  const chainReport = async (userId: string, query = RANGE) => {
    const res = await api().get(`/reports/overview?${query}`).set(as(userId)).expect(200);
    return res.body as ReportOverview;
  };
  const cell = (report: ReportOverview, dow: number, hour: number) =>
    report.occupancy.heatmap.find((c) => c.dow === dow && c.hour === hour)?.rate;

  beforeAll(async () => {
    db = new Client({ connectionString: assertLocalDatabase(process.env.DIRECT_URL) });
    await db.connect();
    await removeTestData(db);
    await insertTestData(db);

    process.env.DEFAULT_ORGANIZATION_ID = ORG_R;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const tokens = app.get(TokenService);
    for (const [userId, org] of [
      [OWNER_R, ORG_R],
      [MGR_R1, ORG_R],
      [STAFF_R1, ORG_R],
      [CUST_R, ORG_R],
      [OWNER_S, ORG_S],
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

  describe('Doanh thu', () => {
    it('chi nhánh R1: tổng theo loại và phương thức; bỏ hóa đơn hủy, hóa đơn chưa thu để riêng', async () => {
      const report = await branchReport(MGR_R1, BRANCH_R1);
      expect(report.branchId).toBe(BRANCH_R1);
      expect(report.revenue.total).toBe(9000 + 14000 + 500000 + 45000);
      expect(report.revenue.byType).toEqual({ seat: 23000, order: 45000, membership: 500000 });
      expect(report.revenue.byMethod).toEqual({ cash: 509000, bankTransfer: 59000 });
      expect(report.revenue.invoiceCount).toBe(4);
      expect(report.revenue.unpaid).toEqual({ amount: 7000, count: 1 });
    });

    it('chia ngày theo giờ VN: hóa đơn thu 00:30 thứ Ba thuộc ngày 03/11, không thuộc 02/11', async () => {
      const report = await branchReport(MGR_R1, BRANCH_R1);
      expect(report.revenue.series).toEqual([
        { bucket: '2026-11-02', seat: 14000, order: 0, membership: 500000, total: 514000, invoiceCount: 2 },
        { bucket: '2026-11-03', seat: 9000, order: 45000, membership: 0, total: 54000, invoiceCount: 2 },
      ]);
    });

    it('toàn chuỗi (chủ R): cộng các chi nhánh, có so sánh chi nhánh; không lẫn tổ chức S', async () => {
      const report = await chainReport(OWNER_R);
      expect(report.branchId).toBeNull();
      expect(report.revenue.total).toBe(568000 + 18000);
      expect(report.capacity).toBe(30);
      expect(report.branches.map((b) => [b.code, b.revenue, b.sessionCount])).toEqual([
        ['R1', 568000, 3],
        ['R2', 18000, 1],
      ]);
    });

    it('chia theo tuần: tuần bắt đầu thứ Hai, có cả tuần trống', async () => {
      const report = await chainReport(OWNER_R, 'from=2026-11-02&to=2026-11-15&granularity=week');
      expect(report.revenue.series.map((p) => [p.bucket, p.total])).toEqual([
        ['2026-11-02', 586000],
        ['2026-11-09', 0],
      ]);
    });
  });

  describe('Công suất', () => {
    it('phiên 23:30–00:30 tách vào ô 23:00 thứ Hai và ô 00:00 thứ Ba (mỗi ô 30 phút / 10 chỗ)', async () => {
      const report = await branchReport(MGR_R1, BRANCH_R1);
      expect(cell(report, 1, 23)).toBe(0.05);
      expect(cell(report, 2, 0)).toBe(0.05);
      expect(cell(report, 1, 22)).toBe(0);
      expect(cell(report, 2, 1)).toBe(0);
    });

    it('bỏ phiên hủy: 10:00–11:00 chỉ có phiên thường (0,1), 11:00–12:00 trống', async () => {
      const report = await branchReport(MGR_R1, BRANCH_R1);
      expect(cell(report, 1, 9)).toBe(0.1);
      expect(cell(report, 1, 10)).toBe(0.1);
      expect(cell(report, 1, 11)).toBe(0);
      expect(report.occupancy.sessionCount).toBe(3);
    });

    it('tổng giờ-ghế và tỉ lệ trung bình: 4 giờ-ghế / (10 chỗ × 48 giờ)', async () => {
      const report = await branchReport(MGR_R1, BRANCH_R1);
      expect(report.occupancy.usedSeatHours).toBe(4);
      expect(report.occupancy.availableSeatHours).toBe(480);
      expect(report.occupancy.averageRate).toBeCloseTo(4 / 480, 4);
      // Ngày không có trong khoảng (thứ Tư): chưa có giờ nào nên null.
      expect(cell(report, 3, 9)).toBeNull();
    });

    it('toàn chuỗi cộng sức chứa: 20:00 thứ Hai = 1 giờ-ghế ở R2 / 30 chỗ', async () => {
      const report = await chainReport(OWNER_R);
      expect(cell(report, 1, 20)).toBeCloseTo(1 / 30, 4);
      expect(report.branches.find((b) => b.code === 'R2')?.occupancyRate).toBeCloseTo(2 / (20 * 48), 4);
    });
  });

  describe('Quyền và cô lập', () => {
    it('chưa đăng nhập: 401', async () => {
      await api().get(`/reports/overview?${RANGE}`).expect(401);
    });

    it('nhân viên và khách không xem được báo cáo, kể cả chi nhánh mình', async () => {
      await api().get(`/branches/${BRANCH_R1}/reports/overview?${RANGE}`).set(as(STAFF_R1)).expect(403);
      await api().get(`/reports/overview?${RANGE}`).set(as(STAFF_R1)).expect(403);
      await api().get(`/branches/${BRANCH_R1}/reports/overview?${RANGE}`).set(as(CUST_R)).expect(403);
    });

    it('quản lý R1 không xem được R2, không xem được báo cáo toàn chuỗi', async () => {
      await api().get(`/branches/${BRANCH_R2}/reports/overview?${RANGE}`).set(as(MGR_R1)).expect(403);
      const res = await api().get(`/reports/overview?${RANGE}`).set(as(MGR_R1)).expect(403);
      expect((res.body as { message: string }).message).toMatch(/toàn chuỗi/);
    });

    it('chủ chuỗi tổ chức S không đọc được chi nhánh của R (404), báo cáo của S chỉ có dữ liệu S', async () => {
      await api().get(`/branches/${BRANCH_R1}/reports/overview?${RANGE}`).set(as(OWNER_S)).expect(404);
      const report = await chainReport(OWNER_S);
      expect(report.revenue.total).toBe(99000);
      expect(report.branches.map((b) => b.code)).toEqual(['S1']);
    });

    it('khoảng ngày sai: 400', async () => {
      await api().get('/reports/overview?from=2026-01-01&to=2026-12-31').set(as(OWNER_R)).expect(400);
      await api().get('/reports/overview?from=2026-11-03&to=2026-11-02').set(as(OWNER_R)).expect(400);
      await api().get('/reports/overview?from=2026-11-02').set(as(OWNER_R)).expect(400);
    });
  });
});
