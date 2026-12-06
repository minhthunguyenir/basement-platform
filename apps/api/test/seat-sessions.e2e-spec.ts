/**
 * Test tích hợp phân hệ B trên PostgreSQL thật (đã migrate), chạy app bằng role basement_app
 * nên RLS có hiệu lực. Dữ liệu test nằm trong hai tổ chức riêng (T và U), tạo bằng DIRECT_URL
 * (superuser) và xóa khi xong; không đụng dữ liệu seed.
 *
 * Kiểm tra: check-in/out, hết chỗ, khách vãng lai, phân quyền theo vai trò và chi nhánh (guard API + RLS),
 * cô lập tổ chức, đẩy số chỗ qua WebSocket, và hai quầy tranh chỗ cuối cùng.
 *
 * Chạy: pnpm --filter @basement/api test:e2e   (cần DATABASE_URL, DIRECT_URL, AUTH_JWT_SECRET)
 */
import 'dotenv/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TokenService } from '@nestjs/authentication';
import { Client } from 'pg';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import type { AddressInfo } from 'node:net';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { ORGANIZATION_CLAIM } from '../src/auth/auth.types';
import { OccupancyService } from '../src/occupancy/occupancy.service';
import type { PublicOccupancy } from '../src/occupancy/occupancy.types';
import { deletePricing, deleteSessionsAndBilling, insertStandardPricing } from './billing-fixtures';

const ORG_T = '00000000-0000-4000-a000-0000000000e1';
const ORG_U = '00000000-0000-4000-a000-0000000000e2';
const BRANCH_T1 = '00000000-0000-4000-b000-0000000000e1'; // sức chứa 2
const BRANCH_T2 = '00000000-0000-4000-b000-0000000000e2';
const BRANCH_U1 = '00000000-0000-4000-b000-0000000000e3';
const STAFF_T1 = '00000000-0000-4000-c000-0000000000e1';
const STAFF_T2 = '00000000-0000-4000-c000-0000000000e2';
const STAFF_U = '00000000-0000-4000-c000-0000000000e3';
const CUST_A = '00000000-0000-4000-c000-0000000000e4';
const OWNER_T = '00000000-0000-4000-c000-0000000000e8'; // chủ chuỗi T (toàn chuỗi)
const MANAGER_T1 = '00000000-0000-4000-c000-0000000000e9'; // quản lý chi nhánh T1
const OWNER_U = '00000000-0000-4000-c000-0000000000ea'; // chủ chuỗi tổ chức khác
const ACCOUNT_PHONE = '0911000005'; // số điện thoại của khách có tài khoản CUST_B

const TEST_ORGS = [ORG_T, ORG_U];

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
  await db.query(`INSERT INTO organizations (id, name, slug) VALUES ($1, 'E2E T', 'e2e-t'), ($2, 'E2E U', 'e2e-u')`, [
    ORG_T,
    ORG_U,
  ]);
  await db.query(
    `INSERT INTO branches (id, organization_id, code, name, capacity) VALUES
       ($1, $4, 'E2E1', 'E2E Một', 2), ($2, $4, 'E2E2', 'E2E Hai', 5), ($3, $5, 'E2EU', 'E2E Khác', 5)`,
    [BRANCH_T1, BRANCH_T2, BRANCH_U1, ORG_T, ORG_U],
  );
  await db.query(
    `INSERT INTO users (id, organization_id, full_name, phone, email, password_hash, member_code) VALUES
       ($1, $8, 'NV T1', NULL, 'e2e.t1@test.local', '!e2e', 'E2E-S1'),
       ($2, $8, 'NV T2', NULL, 'e2e.t2@test.local', '!e2e', 'E2E-S2'),
       ($3, $9, 'NV U', NULL, 'e2e.u@test.local', '!e2e', 'E2E-SU'),
       ($4, $8, 'Khách A', NULL, 'e2e.a@test.local', '!e2e', 'E2E-A'),
       ($5, $8, 'Khách B', $10, NULL, '!e2e', 'E2E-B'),
       ($6, $8, 'Khách C', NULL, 'e2e.c@test.local', '!e2e', 'E2E-C'),
       ($7, $8, 'Khách D', NULL, 'e2e.d@test.local', '!e2e', 'E2E-D'),
       ($11, $8, 'Chủ T', NULL, 'e2e.owner.t@test.local', '!e2e', 'E2E-OT'),
       ($12, $8, 'QL T1', NULL, 'e2e.mgr.t1@test.local', '!e2e', 'E2E-M1'),
       ($13, $9, 'Chủ U', NULL, 'e2e.owner.u@test.local', '!e2e', 'E2E-OU')`,
    [
      STAFF_T1,
      STAFF_T2,
      STAFF_U,
      CUST_A,
      '00000000-0000-4000-c000-0000000000e5',
      '00000000-0000-4000-c000-0000000000e6',
      '00000000-0000-4000-c000-0000000000e7',
      ORG_T,
      ORG_U,
      ACCOUNT_PHONE,
      OWNER_T,
      MANAGER_T1,
      OWNER_U,
    ],
  );
  await db.query(
    `INSERT INTO user_roles (organization_id, user_id, branch_id, role) VALUES
       ($1, $3, $6, 'staff'), ($1, $4, $7, 'staff'), ($2, $5, $8, 'staff'), ($1, $9, NULL, 'customer'),
       ($1, $10, NULL, 'owner'), ($1, $11, $6, 'branch_manager'), ($2, $12, NULL, 'owner')`,
    [ORG_T, ORG_U, STAFF_T1, STAFF_T2, STAFF_U, BRANCH_T1, BRANCH_T2, BRANCH_U1, CUST_A, OWNER_T, MANAGER_T1, OWNER_U],
  );
  // Check-out lập hóa đơn nên chi nhánh cần bảng giá (chi tiết tính tiền: seat-billing.e2e-spec.ts).
  await insertStandardPricing(db, [BRANCH_T1, BRANCH_T2, BRANCH_U1]);
}

/** Chờ sự kiện `occupancy` thỏa điều kiện. */
function nextOccupancy(socket: Socket, accept: (data: PublicOccupancy) => boolean): Promise<PublicOccupancy> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('occupancy', onData);
      reject(new Error('Không nhận được sự kiện occupancy trong 5 giây'));
    }, 5000);
    const onData = (data: PublicOccupancy) => {
      if (accept(data)) {
        clearTimeout(timer);
        socket.off('occupancy', onData);
        resolve(data);
      }
    };
    socket.on('occupancy', onData);
  });
}

const t1 = (data: PublicOccupancy) => data.branches.find((b) => b.branchId === BRANCH_T1)!;

describe('Phân hệ B: check-in/check-out và số chỗ trống (e2e)', () => {
  let app: INestApplication;
  let db: Client;
  let baseUrl: string;
  const token: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const as = (userId: string) => ({ Authorization: `Bearer ${token[userId]}` });
  const checkIn = (userId: string, branchId: string, body: object) =>
    api().post(`/branches/${branchId}/seat-sessions`).set(as(userId)).send(body);

  beforeAll(async () => {
    db = new Client({ connectionString: assertLocalDatabase(process.env.DIRECT_URL) });
    await db.connect();
    await removeTestData(db);
    await insertTestData(db);

    // Trang công khai dùng tổ chức mặc định: trỏ vào tổ chức test.
    process.env.DEFAULT_ORGANIZATION_ID = ORG_T;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;

    const tokens = app.get(TokenService);
    for (const [userId, org] of [
      [STAFF_T1, ORG_T],
      [STAFF_T2, ORG_T],
      [STAFF_U, ORG_U],
      [CUST_A, ORG_T],
      [OWNER_T, ORG_T],
      [MANAGER_T1, ORG_T],
      [OWNER_U, ORG_U],
    ]) {
      const issued = await tokens.issue(userId, { method: 'password', claims: { [ORGANIZATION_CLAIM]: org } });
      token[userId] = issued.accessToken;
    }
  });

  beforeEach(async () => {
    await deleteSessionsAndBilling(db, TEST_ORGS);
    await db.query('DELETE FROM users WHERE organization_id = ANY($1) AND is_guest', [TEST_ORGS]);
    // Vừa xóa thẳng trong DB (không qua API): đồng bộ lại bộ đệm.
    await app.get(OccupancyService).publishChange(ORG_T);
  });

  afterAll(async () => {
    await app?.close();
    if (db) {
      await removeTestData(db);
      await db.end();
    }
  });

  it('khách chưa đăng nhập xem được số chỗ; không check-in được', async () => {
    const res = await api().get('/occupancy').expect(200);
    expect(res.body.branches.map((b: { branchCode: string }) => b.branchCode).sort()).toEqual(['E2E1', 'E2E2']);
    expect(t1(res.body)).toMatchObject({ capacity: 2, activeSessions: 0, freeSeats: 2 });

    await api().post(`/branches/${BRANCH_T1}/seat-sessions`).send({ seatingType: 'laptop', memberCode: 'E2E-A' }).expect(401);
  });

  it('check-in → check-out: số chỗ đổi theo, check-out lần hai báo 409', async () => {
    const opened = await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-A' }).expect(201);
    expect(opened.body).toMatchObject({ status: 'active', seatingType: 'laptop', customer: { memberCode: 'E2E-A' } });
    expect(t1((await api().get('/occupancy')).body).freeSeats).toBe(1);

    const active = await api()
      .get(`/branches/${BRANCH_T1}/seat-sessions/active?memberCode=E2E-A`)
      .set(as(STAFF_T1))
      .expect(200);
    expect(active.body.map((s: { id: string }) => s.id)).toEqual([opened.body.id]);

    const closed = await api().post(`/seat-sessions/${opened.body.id}/check-out`).set(as(STAFF_T1)).expect(200);
    expect(closed.body).toMatchObject({ status: 'closed', closeType: 'normal', invoice: { status: 'unpaid' } });
    expect(closed.body.endedAt).toBe(closed.body.closedAt);
    expect(t1((await api().get('/occupancy')).body).freeSeats).toBe(2);

    await api().post(`/seat-sessions/${opened.body.id}/check-out`).set(as(STAFF_T1)).expect(409);
  });

  it('mỗi khách một phiên mở trong cả tổ chức; báo chi nhánh đang có phiên', async () => {
    await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-A' }).expect(201);
    const res = await checkIn(STAFF_T2, BRANCH_T2, { seatingType: 'laptop', memberCode: 'E2E-A' }).expect(409);
    expect(res.body.message).toContain('E2E Một');
  });

  it('hết chỗ thì chặn check-in (409)', async () => {
    await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-A' }).expect(201);
    await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'no_laptop', memberCode: 'E2E-C' }).expect(201);
    const res = await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-D' }).expect(409);
    expect(res.body.message).toBe('Chi nhánh đã hết chỗ.');
  });

  it('nhiều quầy cùng lúc tranh 2 chỗ: đúng 2 phiên được mở, không vượt sức chứa', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', guest: { fullName: `Khách tranh chỗ ${i}` } }),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(2);
    expect(statuses.filter((s) => s === 409)).toHaveLength(6);
    expect(t1((await api().get('/occupancy')).body)).toMatchObject({ activeSessions: 2, freeSeats: 0 });
  });

  it('khách vãng lai: tạo mới với mã BSM-, lần sau cùng số điện thoại thì dùng lại', async () => {
    const first = await checkIn(STAFF_T1, BRANCH_T1, {
      seatingType: 'no_laptop',
      guest: { phone: '0911999001', fullName: 'Lan' },
    }).expect(201);
    expect(first.body.customer).toMatchObject({ isGuest: true, fullName: 'Lan', phone: '0911999001' });
    expect(first.body.customer.memberCode).toMatch(/^BSM-/);
    await api().post(`/seat-sessions/${first.body.id}/check-out`).set(as(STAFF_T1)).expect(200);

    const again = await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', guest: { phone: '0911999001' } }).expect(201);
    expect(again.body.customer.id).toBe(first.body.customer.id);
  });

  it('số điện thoại thuộc tài khoản khách hàng thì yêu cầu quét mã thành viên', async () => {
    const res = await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', guest: { phone: ACCOUNT_PHONE } }).expect(409);
    expect(res.body.message).toContain('quét mã thành viên');
  });

  it('đóng phiên quên: bắt buộc lý do, giờ rời không sớm hơn giờ vào', async () => {
    const opened = await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-A' }).expect(201);
    const url = `/seat-sessions/${opened.body.id}/manual-close`;

    await api().post(url).set(as(STAFF_T1)).send({}).expect(400);
    await api().post(url).set(as(STAFF_T1)).send({ reason: 'Quên', endedAt: '2000-01-01T00:00:00Z' }).expect(400);

    const closed = await api().post(url).set(as(STAFF_T1)).send({ reason: 'Khách quên check-out' }).expect(200);
    expect(closed.body).toMatchObject({ status: 'closed', closeType: 'manual', closeReason: 'Khách quên check-out' });
  });

  it('hủy phiên mở nhầm: bắt buộc lý do, trả lại chỗ', async () => {
    const opened = await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-A' }).expect(201);
    await api().post(`/seat-sessions/${opened.body.id}/void`).set(as(STAFF_T1)).send({ reason: ' ' }).expect(400);

    const voided = await api()
      .post(`/seat-sessions/${opened.body.id}/void`)
      .set(as(STAFF_T1))
      .send({ reason: 'Mở nhầm khách' })
      .expect(200);
    expect(voided.body).toMatchObject({ status: 'void', voidReason: 'Mở nhầm khách' });
    expect(t1((await api().get('/occupancy')).body).freeSeats).toBe(2);
  });

  describe('phân quyền và cô lập dữ liệu', () => {
    let sessionId: string;

    beforeEach(async () => {
      sessionId = (await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-A' }).expect(201)).body.id;
    });

    it('nhân viên chi nhánh khác (cùng tổ chức): không check-in, không xem, không đóng phiên', async () => {
      await checkIn(STAFF_T2, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-C' }).expect(403);
      await api().get(`/branches/${BRANCH_T1}/seat-sessions/active`).set(as(STAFF_T2)).expect(403);
      // RLS ẩn phiên của chi nhánh không được giao: như không tồn tại.
      await api().post(`/seat-sessions/${sessionId}/check-out`).set(as(STAFF_T2)).expect(404);
    });

    it('nhân viên tổ chức khác: không thấy chi nhánh, phiên hay khách của tổ chức này', async () => {
      // Chi nhánh không nằm trong vai trò của họ: guard API chặn 403 (uuid bất kỳ cũng 403, không lộ chi nhánh có tồn tại).
      await checkIn(STAFF_U, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-C' }).expect(403);
      await api().get(`/branches/${BRANCH_T1}/seat-sessions/active`).set(as(STAFF_U)).expect(403);
      await api().post(`/seat-sessions/${sessionId}/check-out`).set(as(STAFF_U)).expect(404);
      // Mã thành viên của tổ chức T không tồn tại trong tổ chức U.
      await checkIn(STAFF_U, BRANCH_U1, { seatingType: 'laptop', memberCode: 'E2E-C' }).expect(404);
    });

    it('khách hàng: bị chặn 403 ở cả 5 route, kể cả phiên của chính mình', async () => {
      const needStaff = 'Thao tác này cần vai trò chủ chuỗi, quản lý chi nhánh hoặc nhân viên.';
      const responses = [
        await checkIn(CUST_A, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-C' }),
        await api().get(`/branches/${BRANCH_T1}/seat-sessions/active`).set(as(CUST_A)),
        await api().post(`/seat-sessions/${sessionId}/check-out`).set(as(CUST_A)),
        await api().post(`/seat-sessions/${sessionId}/manual-close`).set(as(CUST_A)).send({ reason: 'x' }),
        await api().post(`/seat-sessions/${sessionId}/void`).set(as(CUST_A)).send({ reason: 'x' }),
      ];
      for (const res of responses) {
        expect([res.status, res.body.message]).toEqual([403, needStaff]);
      }
    });

    it('nhân viên ngồi làm khách ở chi nhánh khác: thấy phiên của mình (RLS) nhưng không tự đóng được', async () => {
      // STAFF_T2 làm việc ở T2, đến T1 ngồi học. Guard cho qua (có vai trò nhân viên), service kiểm tra
      // chi nhánh của phiên (T1) và chặn.
      const own = (await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-S2' }).expect(201)).body;
      const res = await api().post(`/seat-sessions/${own.id}/check-out`).set(as(STAFF_T2)).expect(403);
      expect(res.body.message).toBe('Bạn không có vai trò chủ chuỗi, quản lý chi nhánh hoặc nhân viên tại chi nhánh này.');
      const { rows } = await db.query('SELECT status FROM seat_sessions WHERE id = $1', [own.id]);
      expect(rows[0].status).toBe('active');
    });

    it('nhân viên chi nhánh khác: thông báo 403 nói rõ là sai chi nhánh', async () => {
      const res = await checkIn(STAFF_T2, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-C' }).expect(403);
      expect(res.body.message).toBe('Bạn không có vai trò chủ chuỗi, quản lý chi nhánh hoặc nhân viên tại chi nhánh này.');
    });

    it('chủ chuỗi: thao tác được ở mọi chi nhánh của tổ chức mình', async () => {
      await checkIn(OWNER_T, BRANCH_T2, { seatingType: 'laptop', memberCode: 'E2E-C' }).expect(201);
      const active = await api().get(`/branches/${BRANCH_T1}/seat-sessions/active`).set(as(OWNER_T)).expect(200);
      expect(active.body.map((s: { id: string }) => s.id)).toEqual([sessionId]);
      await api().post(`/seat-sessions/${sessionId}/void`).set(as(OWNER_T)).send({ reason: 'Mở nhầm khách' }).expect(200);
    });

    it('quản lý chi nhánh: được ở chi nhánh mình, bị chặn ở chi nhánh khác', async () => {
      await api().get(`/branches/${BRANCH_T1}/seat-sessions/active`).set(as(MANAGER_T1)).expect(200);
      await checkIn(MANAGER_T1, BRANCH_T2, { seatingType: 'laptop', memberCode: 'E2E-C' }).expect(403);
      await api()
        .post(`/seat-sessions/${sessionId}/manual-close`)
        .set(as(MANAGER_T1))
        .send({ reason: 'Khách quên check-out' })
        .expect(200);
    });

    it('nhân viên được hủy phiên mở nhầm ở chi nhánh mình; voided_by ghi người hủy', async () => {
      await api().post(`/seat-sessions/${sessionId}/void`).set(as(STAFF_T1)).send({ reason: 'Nhầm khách' }).expect(200);
      const { rows } = await db.query('SELECT voided_by, void_reason FROM seat_sessions WHERE id = $1', [sessionId]);
      expect(rows[0]).toEqual({ voided_by: STAFF_T1, void_reason: 'Nhầm khách' });
    });

    it('chủ chuỗi tổ chức khác: guard API cho qua (toàn chuỗi), nhưng RLS vẫn cô lập tổ chức (404)', async () => {
      await checkIn(OWNER_U, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-C' }).expect(404);
      await api().get(`/branches/${BRANCH_T1}/seat-sessions/active`).set(as(OWNER_U)).expect(404);
      await api().post(`/seat-sessions/${sessionId}/check-out`).set(as(OWNER_U)).expect(404);
      await api().post(`/seat-sessions/${sessionId}/void`).set(as(OWNER_U)).send({ reason: 'x' }).expect(404);
    });
  });

  describe('guard phân quyền toàn cục không khóa nhầm route khác', () => {
    it('số chỗ trống công khai cho mọi người: chưa đăng nhập, khách hàng, nhân viên, token hỏng', async () => {
      await api().get('/occupancy').expect(200);
      await api().get('/occupancy').set(as(CUST_A)).expect(200);
      await api().get('/occupancy').set(as(STAFF_T1)).expect(200);
      await api().get('/occupancy').set({ Authorization: 'Bearer token-hong' }).expect(200);
    });

    it('/auth/me trả vai trò đã nạp lúc xác thực', async () => {
      const res = await api().get('/auth/me').set(as(MANAGER_T1)).expect(200);
      expect(res.body.roles).toEqual([
        { role: 'branch_manager', branch: { id: BRANCH_T1, code: 'E2E1', name: 'E2E Một' } },
      ]);
    });

    it('route sách và phiếu mượn (dịch vụ tự kiểm tra vai trò) vẫn vào được', async () => {
      await api().get('/books').set(as(STAFF_T1)).expect(200);
      await api().get('/book-loans').set(as(STAFF_T1)).expect(200);
      await api().get('/book-loans').set(as(CUST_A)).expect(200);
    });
  });

  it('WebSocket: vừa nối nhận số hiện tại, check-in xong nhận số mới', async () => {
    const socket = io(`${baseUrl}/occupancy`, { transports: ['websocket'], reconnection: false });
    try {
      const initial = await nextOccupancy(socket, () => true);
      expect(t1(initial).freeSeats).toBe(2);

      const update = nextOccupancy(socket, (data) => t1(data).freeSeats === 1);
      await checkIn(STAFF_T1, BRANCH_T1, { seatingType: 'laptop', memberCode: 'E2E-A' }).expect(201);
      expect(t1(await update)).toMatchObject({ activeSessions: 1, freeSeats: 1 });
    } finally {
      socket.disconnect();
    }
  });
});
