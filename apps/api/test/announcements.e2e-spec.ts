/**
 * Test tích hợp phân hệ H: thông báo, trên PostgreSQL thật, app chạy bằng role basement_app nên RLS có hiệu lực.
 * Dữ liệu nằm trong hai tổ chức riêng (H và K), tạo bằng DIRECT_URL và xóa khi xong.
 *
 * Kiểm tra: phạm vi người đọc (nhân viên theo chi nhánh, khách không thấy bài nhân viên, bài chưa đăng/hết hạn/đã
 * xóa không hiện, kể cả với chủ chuỗi), thứ tự ghim, quyền soạn (nhân viên không soạn, quản lý chi nhánh không soạn
 * bài toàn chuỗi), đánh dấu đã đọc lặp lại, thống kê đã đọc, xóa mềm và cô lập tổ chức.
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

const ORG_H = '00000000-0000-4000-a000-0000000000b1';
const ORG_K = '00000000-0000-4000-a000-0000000000b2';
const BRANCH_H1 = '00000000-0000-4000-b000-0000000000b1';
const BRANCH_H2 = '00000000-0000-4000-b000-0000000000b2';
const BRANCH_K1 = '00000000-0000-4000-b000-0000000000b3';
const OWNER_H = '00000000-0000-4000-c000-0000000000b1';
const MGR_H1 = '00000000-0000-4000-c000-0000000000b2';
const STAFF_H1 = '00000000-0000-4000-c000-0000000000b3';
const STAFF_H2 = '00000000-0000-4000-c000-0000000000b4';
const CUST_H = '00000000-0000-4000-c000-0000000000b5';
const OWNER_K = '00000000-0000-4000-c000-0000000000b6';
const CUST_K = '00000000-0000-4000-c000-0000000000b7';

// Thông báo của tổ chức H (và một của K).
const A_PINNED = '00000000-0000-4000-f000-0000000000b1'; // toàn chuỗi, tất cả, ghim, đăng 5 ngày trước
const A_CHAIN = '00000000-0000-4000-f000-0000000000b2'; // toàn chuỗi, tất cả, 2 giờ trước
const A_H1_STAFF = '00000000-0000-4000-f000-0000000000b3'; // H1, nhân viên, 1 giờ trước
const A_H2_STAFF = '00000000-0000-4000-f000-0000000000b4'; // H2, nhân viên, 30 phút trước
const A_H2_CUST = '00000000-0000-4000-f000-0000000000b5'; // H2, khách, 3 giờ trước
const A_SCHEDULED = '00000000-0000-4000-f000-0000000000b6'; // toàn chuỗi, tất cả, đăng ngày mai
const A_EXPIRED = '00000000-0000-4000-f000-0000000000b7'; // toàn chuỗi, tất cả, hết hạn hôm qua
const A_DELETED = '00000000-0000-4000-f000-0000000000b8'; // toàn chuỗi, tất cả, đã xóa mềm
const A_K = '00000000-0000-4000-f000-0000000000b9'; // tổ chức K, toàn chuỗi, tất cả

const TEST_ORGS = [ORG_H, ORG_K];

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
  await db.query('DELETE FROM announcement_reads WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM announcements WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM user_roles WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM users WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM branches WHERE organization_id = ANY($1)', [TEST_ORGS]);
  await db.query('DELETE FROM organizations WHERE id = ANY($1)', [TEST_ORGS]);
}

async function insertTestData(db: Client) {
  await db.query(
    `INSERT INTO organizations (id, name, slug) VALUES ($1, 'E2E H', 'e2e-ann-h'), ($2, 'E2E K', 'e2e-ann-k')`,
    [ORG_H, ORG_K],
  );
  await db.query(
    `INSERT INTO branches (id, organization_id, code, name, capacity) VALUES
       ($1, $4, 'H1', 'E2E H Một', 10), ($2, $4, 'H2', 'E2E H Hai', 10), ($3, $5, 'K1', 'E2E K Một', 10)`,
    [BRANCH_H1, BRANCH_H2, BRANCH_K1, ORG_H, ORG_K],
  );
  await db.query(
    `INSERT INTO users (id, organization_id, full_name, email, password_hash, member_code) VALUES
       ($1, $8, 'Chủ H', 'e2e.ann.owner.h@test.local', '!e2e', 'E2E-AOH'),
       ($2, $8, 'QL H1', 'e2e.ann.mgr.h1@test.local', '!e2e', 'E2E-AMH1'),
       ($3, $8, 'NV H1', 'e2e.ann.staff.h1@test.local', '!e2e', 'E2E-ASH1'),
       ($4, $8, 'NV H2', 'e2e.ann.staff.h2@test.local', '!e2e', 'E2E-ASH2'),
       ($5, $8, 'Khách H', 'e2e.ann.cust.h@test.local', '!e2e', 'E2E-ACH'),
       ($6, $9, 'Chủ K', 'e2e.ann.owner.k@test.local', '!e2e', 'E2E-AOK'),
       ($7, $9, 'Khách K', 'e2e.ann.cust.k@test.local', '!e2e', 'E2E-ACK')`,
    [OWNER_H, MGR_H1, STAFF_H1, STAFF_H2, CUST_H, OWNER_K, CUST_K, ORG_H, ORG_K],
  );
  await db.query(
    `INSERT INTO user_roles (organization_id, user_id, branch_id, role) VALUES
       ($1, $3, NULL, 'owner'), ($1, $4, $10, 'branch_manager'), ($1, $5, $10, 'staff'), ($1, $6, $11, 'staff'),
       ($1, $7, NULL, 'customer'), ($2, $8, NULL, 'owner'), ($2, $9, NULL, 'customer')`,
    [ORG_H, ORG_K, OWNER_H, MGR_H1, STAFF_H1, STAFF_H2, CUST_H, OWNER_K, CUST_K, BRANCH_H1, BRANCH_H2],
  );
  await db.query(
    `INSERT INTO announcements (id, organization_id, branch_id, audience, title, body, publish_at, expires_at,
                                is_pinned, created_by, deleted_at) VALUES
       ($1, $10, NULL, 'all', 'Ghim', '...', now() - interval '5 days', NULL, true, $12, NULL),
       ($2, $10, NULL, 'all', 'Toàn chuỗi', '...', now() - interval '2 hours', NULL, false, $12, NULL),
       ($3, $10, $14, 'staff', 'Họp ca H1', '...', now() - interval '1 hour', NULL, false, $13, NULL),
       ($4, $10, $15, 'staff', 'Họp ca H2', '...', now() - interval '30 minutes', NULL, false, $12, NULL),
       ($5, $10, $15, 'customers', 'Giảm giá H2', '...', now() - interval '3 hours', NULL, false, $12, NULL),
       ($6, $10, NULL, 'all', 'Lên lịch', '...', now() + interval '1 day', NULL, false, $12, NULL),
       ($7, $10, NULL, 'all', 'Hết hạn', '...', now() - interval '2 days', now() - interval '1 day', false, $12, NULL),
       ($8, $10, NULL, 'all', 'Đã xóa', '...', now() - interval '1 hour', NULL, false, $12, now()),
       ($9, $11, NULL, 'all', 'Thông báo K', '...', now() - interval '1 hour', NULL, false, $16, NULL)`,
    [
      A_PINNED,
      A_CHAIN,
      A_H1_STAFF,
      A_H2_STAFF,
      A_H2_CUST,
      A_SCHEDULED,
      A_EXPIRED,
      A_DELETED,
      A_K,
      ORG_H,
      ORG_K,
      OWNER_H,
      MGR_H1,
      BRANCH_H1,
      BRANCH_H2,
      OWNER_K,
    ],
  );
}

interface FeedItem {
  id: string;
  branch: { id: string; code: string } | null;
  readAt: string | null;
}
interface FeedBody {
  items: FeedItem[];
  total: number;
  unreadCount: number;
}
interface ManagedItem {
  id: string;
  status: string;
  readCount: number;
  isPinned: boolean;
  createdBy: { id: string };
}

describe('Phân hệ H: thông báo (e2e)', () => {
  let app: INestApplication;
  let db: Client;
  const token: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const as = (userId: string) => ({ Authorization: `Bearer ${token[userId]}` });
  const feedAs = async (userId: string, query = '') => {
    const res = await api().get(`/announcements${query}`).set(as(userId)).expect(200);
    return res.body as FeedBody;
  };
  const feedIds = async (userId: string, query = '') => (await feedAs(userId, query)).items.map((item) => item.id);
  const manageAs = async (userId: string, status = 'active') => {
    const res = await api().get(`/announcements/manage?status=${status}`).set(as(userId)).expect(200);
    return (res.body as { items: ManagedItem[] }).items;
  };
  const draft = (branchId: string | null, extra: Record<string, unknown> = {}) => ({
    title: 'Bài test',
    body: 'Nội dung',
    audience: 'all',
    branchId,
    ...extra,
  });

  beforeAll(async () => {
    db = new Client({ connectionString: assertLocalDatabase(process.env.DIRECT_URL) });
    await db.connect();
    await removeTestData(db);
    await insertTestData(db);

    process.env.DEFAULT_ORGANIZATION_ID = ORG_H;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const tokens = app.get(TokenService);
    for (const [userId, org] of [
      [OWNER_H, ORG_H],
      [MGR_H1, ORG_H],
      [STAFF_H1, ORG_H],
      [STAFF_H2, ORG_H],
      [CUST_H, ORG_H],
      [OWNER_K, ORG_K],
      [CUST_K, ORG_K],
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

  describe('Bảng tin người đọc', () => {
    it('chưa đăng nhập: 401', async () => {
      await api().get('/announcements').expect(401);
    });

    it('nhân viên H1 thấy bài toàn chuỗi + bài nhân viên H1, ghim trước rồi mới đăng trước; không thấy bài H2', async () => {
      expect(await feedIds(STAFF_H1)).toEqual([A_PINNED, A_H1_STAFF, A_CHAIN]);
    });

    it('nhân viên H2 không thấy bài nhân viên của H1', async () => {
      expect(await feedIds(STAFF_H2)).toEqual([A_PINNED, A_H2_STAFF, A_CHAIN]);
    });

    it('khách không thấy bài nhân viên; thấy bài khách của mọi chi nhánh, kèm nhãn chi nhánh', async () => {
      const feed = await feedAs(CUST_H);
      expect(feed.items.map((item) => item.id)).toEqual([A_PINNED, A_CHAIN, A_H2_CUST]);
      expect(feed.items.find((item) => item.id === A_H2_CUST)?.branch?.code).toBe('H2');
      expect(feed.items.find((item) => item.id === A_CHAIN)?.branch).toBeNull();
    });

    it('chủ chuỗi đọc bảng tin như nhân viên: không lẫn bài khách, bài lên lịch, hết hạn, đã xóa', async () => {
      expect(await feedIds(OWNER_H)).toEqual([A_PINNED, A_H2_STAFF, A_H1_STAFF, A_CHAIN]);
    });

    it('lọc theo chi nhánh: bài của chi nhánh đó + bài toàn chuỗi', async () => {
      expect(await feedIds(CUST_H, `?branchId=${BRANCH_H1}`)).toEqual([A_PINNED, A_CHAIN]);
      expect(await feedIds(CUST_H, `?branchId=${BRANCH_H2}`)).toEqual([A_PINNED, A_CHAIN, A_H2_CUST]);
    });

    it('phân trang giữ tổng và số chưa đọc', async () => {
      const feed = await feedAs(OWNER_H, '?pageSize=2');
      expect(feed.items).toHaveLength(2);
      expect(feed.total).toBe(4);
      expect(feed.unreadCount).toBe(4);
    });
  });

  describe('Đánh dấu đã đọc', () => {
    it('chạy được và gọi lặp lại không lỗi', async () => {
      const before = await feedAs(CUST_H);
      await api().post(`/announcements/${A_CHAIN}/read`).set(as(CUST_H)).expect(204);
      await api().post(`/announcements/${A_CHAIN}/read`).set(as(CUST_H)).expect(204);
      const after = await feedAs(CUST_H);
      expect(after.unreadCount).toBe(before.unreadCount - 1);
      expect(after.items.find((item) => item.id === A_CHAIN)?.readAt).not.toBeNull();
      const { rows } = await db.query('SELECT 1 FROM announcement_reads WHERE announcement_id = $1 AND user_id = $2', [
        A_CHAIN,
        CUST_H,
      ]);
      expect(rows).toHaveLength(1);
    });

    it('bài không có trên bảng tin (sai đối tượng, chưa đăng, hết hạn, đã xóa): 404, kể cả với chủ chuỗi', async () => {
      await api().post(`/announcements/${A_H1_STAFF}/read`).set(as(CUST_H)).expect(404);
      for (const id of [A_SCHEDULED, A_EXPIRED, A_DELETED, A_H2_CUST]) {
        await api().post(`/announcements/${id}/read`).set(as(OWNER_H)).expect(404);
      }
    });

    it('đánh dấu tất cả: trả số bài vừa đánh dấu, gọi lại thì 0', async () => {
      const res = await api().post('/announcements/read-all').set(as(STAFF_H1)).expect(200);
      expect(res.body).toEqual({ marked: 3 });
      const again = await api().post('/announcements/read-all').set(as(STAFF_H1)).expect(200);
      expect(again.body).toEqual({ marked: 0 });
      expect((await feedAs(STAFF_H1)).unreadCount).toBe(0);
    });

    it('quản lý xem được ai đã đọc bài trong phạm vi mình', async () => {
      const res = await api().get(`/announcements/${A_CHAIN}/reads`).set(as(OWNER_H)).expect(200);
      const readers = (res.body as { userId: string }[]).map((r) => r.userId).sort();
      expect(readers).toEqual([STAFF_H1, CUST_H].sort());
      const managed = await manageAs(OWNER_H);
      expect(managed.find((item) => item.id === A_CHAIN)?.readCount).toBe(2);
    });
  });

  describe('Soạn thông báo', () => {
    it('nhân viên và khách không soạn được', async () => {
      await api().post('/announcements').set(as(STAFF_H1)).send(draft(BRANCH_H1)).expect(403);
      await api().post('/announcements').set(as(CUST_H)).send(draft(BRANCH_H1)).expect(403);
    });

    it('quản lý chi nhánh không soạn được bài toàn chuỗi hay bài chi nhánh khác', async () => {
      const res = await api().post('/announcements').set(as(MGR_H1)).send(draft(null)).expect(403);
      expect(res.body.message).toContain('toàn chuỗi');
      await api().post('/announcements').set(as(MGR_H1)).send(draft(BRANCH_H2)).expect(403);
    });

    it('quản lý chi nhánh soạn bài cho chi nhánh mình; chủ chuỗi soạn bài toàn chuỗi', async () => {
      const mine = await api().post('/announcements').set(as(MGR_H1)).send(draft(BRANCH_H1, { audience: 'staff' })).expect(201);
      expect(mine.body).toMatchObject({ status: 'active', readCount: 0, createdBy: { id: MGR_H1 } });
      const chain = await api().post('/announcements').set(as(OWNER_H)).send(draft(null, { isPinned: true })).expect(201);
      expect(chain.body).toMatchObject({ branch: null, isPinned: true });
      expect(await feedIds(STAFF_H1)).toContain(mine.body.id);
      expect(await feedIds(STAFF_H2)).not.toContain(mine.body.id);
    });

    it('lên lịch: chưa hiện cho người đọc; hết hạn phải sau thời điểm đăng', async () => {
      const publishAt = new Date(Date.now() + 86_400_000).toISOString();
      const res = await api().post('/announcements').set(as(OWNER_H)).send(draft(null, { publishAt })).expect(201);
      expect(res.body.status).toBe('scheduled');
      expect(await feedIds(CUST_H)).not.toContain(res.body.id);
      expect((await manageAs(OWNER_H, 'scheduled')).map((item) => item.id)).toContain(res.body.id);

      const past = new Date(Date.now() - 60_000).toISOString();
      await api().post('/announcements').set(as(OWNER_H)).send(draft(null, { expiresAt: past })).expect(400);
      await api()
        .patch(`/announcements/${res.body.id}`)
        .set(as(OWNER_H))
        .send({ expiresAt: new Date(Date.now() + 3_600_000).toISOString() })
        .expect(400);
    });

    it('trang quản lý theo trạng thái; quản lý chi nhánh chỉ thấy bài chi nhánh mình', async () => {
      expect((await manageAs(OWNER_H, 'expired')).map((item) => item.id)).toEqual([A_EXPIRED]);
      expect((await manageAs(OWNER_H, 'deleted')).map((item) => item.id)).toEqual([A_DELETED]);
      const mgr = await manageAs(MGR_H1);
      expect(mgr.map((item) => item.id)).toContain(A_H1_STAFF);
      expect(mgr.map((item) => item.id)).not.toContain(A_CHAIN);
      expect(mgr.map((item) => item.id)).not.toContain(A_H2_STAFF);
      await api().get('/announcements/manage').set(as(STAFF_H1)).expect(403);
    });

    it('sửa: quản lý chi nhánh không sửa được bài toàn chuỗi (403) hay bài chi nhánh khác (404)', async () => {
      await api().patch(`/announcements/${A_CHAIN}`).set(as(MGR_H1)).send({ isPinned: true }).expect(403);
      await api().patch(`/announcements/${A_H2_STAFF}`).set(as(MGR_H1)).send({ isPinned: true }).expect(404);
      await api().get(`/announcements/${A_CHAIN}/reads`).set(as(MGR_H1)).expect(403);
      const res = await api().patch(`/announcements/${A_H1_STAFF}`).set(as(MGR_H1)).send({ isPinned: true }).expect(200);
      expect(res.body.isPinned).toBe(true);
      await api().patch(`/announcements/${A_H1_STAFF}`).set(as(MGR_H1)).send({ branchId: BRANCH_H2 }).expect(400);
    });

    it('xóa mềm: người đọc không còn thấy, xóa lại thì 404, không sửa được nữa', async () => {
      const created = await api().post('/announcements').set(as(OWNER_H)).send(draft(BRANCH_H2)).expect(201);
      const id = created.body.id as string;
      expect(await feedIds(STAFF_H2)).toContain(id);
      await api().delete(`/announcements/${id}`).set(as(STAFF_H2)).expect(403);
      await api().delete(`/announcements/${id}`).set(as(OWNER_H)).expect(204);
      expect(await feedIds(STAFF_H2)).not.toContain(id);
      await api().delete(`/announcements/${id}`).set(as(OWNER_H)).expect(404);
      await api().patch(`/announcements/${id}`).set(as(OWNER_H)).send({ title: 'x' }).expect(404);
      expect((await manageAs(OWNER_H, 'deleted')).map((item) => item.id)).toContain(id);
    });
  });

  describe('Cô lập tổ chức', () => {
    it('người tổ chức K chỉ thấy bài của K', async () => {
      expect(await feedIds(CUST_K)).toEqual([A_K]);
      expect(await feedIds(OWNER_K)).toEqual([A_K]);
      expect((await manageAs(OWNER_K)).map((item) => item.id)).toEqual([A_K]);
    });

    it('người tổ chức H không đọc, sửa, xóa hay xem người đọc bài của K', async () => {
      expect(await feedIds(CUST_H)).not.toContain(A_K);
      await api().post(`/announcements/${A_K}/read`).set(as(CUST_H)).expect(404);
      await api().patch(`/announcements/${A_K}`).set(as(OWNER_H)).send({ title: 'x' }).expect(404);
      await api().delete(`/announcements/${A_K}`).set(as(OWNER_H)).expect(404);
      await api().get(`/announcements/${A_K}/reads`).set(as(OWNER_H)).expect(404);
    });

    it('chủ chuỗi K không soạn được bài cho chi nhánh của H', async () => {
      const res = await api().post('/announcements').set(as(OWNER_K)).send(draft(BRANCH_H1));
      expect([403, 404]).toContain(res.status);
      const { rows } = await db.query('SELECT 1 FROM announcements WHERE organization_id = $1', [ORG_K]);
      expect(rows).toHaveLength(1);
    });
  });
});
