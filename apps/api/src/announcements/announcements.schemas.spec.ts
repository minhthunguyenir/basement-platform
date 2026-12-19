import type { AuthUser, AuthUserRole } from '../auth/auth.types';
import {
  feedBranchWhere,
  isChainManager,
  manageScopeWhere,
  readerAudiences,
  readerWhere,
  statusOf,
} from './announcement-scope';
import { createAnnouncementSchema, manageQuerySchema, updateAnnouncementSchema } from './announcements.schemas';

const ID = '00000000-0000-4000-b000-000000000001';
const B1 = { id: '00000000-0000-4000-b000-0000000000b1', code: 'B1', name: 'Một' };
const B2 = { id: '00000000-0000-4000-b000-0000000000b2', code: 'B2', name: 'Hai' };

const user = (roles: AuthUserRole[]): AuthUser => ({
  id: 'u',
  organizationId: 'o',
  fullName: null,
  email: null,
  phone: null,
  memberCode: 'u',
  roles,
});

describe('createAnnouncementSchema', () => {
  const base = { title: 'Nghỉ Tết', body: 'Nội dung', audience: 'all', branchId: null };

  it('nhận bài toàn chuỗi đăng ngay, mặc định không ghim', () => {
    const parsed = createAnnouncementSchema.parse(base);
    expect(parsed.isPinned).toBe(false);
    expect(parsed.publishAt).toBeUndefined();
  });

  it('chuyển thời điểm ISO có múi giờ thành Date', () => {
    const parsed = createAnnouncementSchema.parse({ ...base, branchId: ID, publishAt: '2026-12-30T08:00:00+07:00' });
    expect(parsed.publishAt?.toISOString()).toBe('2026-12-30T01:00:00.000Z');
  });

  it.each([
    ['thiếu branchId (phải ghi rõ null = toàn chuỗi)', { title: 'a', body: 'b', audience: 'all' }],
    ['tiêu đề rỗng', { ...base, title: '   ' }],
    ['tiêu đề quá 200 ký tự', { ...base, title: 'x'.repeat(201) }],
    ['nội dung quá 5000 ký tự', { ...base, body: 'x'.repeat(5001) }],
    ['đối tượng sai', { ...base, audience: 'guests' }],
    ['thời điểm không có múi giờ', { ...base, publishAt: '2026-12-30T08:00:00' }],
    [
      'hết hạn trước khi đăng',
      { ...base, publishAt: '2026-12-30T08:00:00+07:00', expiresAt: '2026-12-30T07:00:00+07:00' },
    ],
    ['trường lạ', { ...base, createdBy: ID }],
  ])('từ chối: %s', (_name, body) => {
    expect(createAnnouncementSchema.safeParse(body).success).toBe(false);
  });
});

describe('updateAnnouncementSchema', () => {
  it('nhận sửa một trường, và bỏ hết hạn bằng null', () => {
    expect(updateAnnouncementSchema.safeParse({ isPinned: true }).success).toBe(true);
    expect(updateAnnouncementSchema.safeParse({ expiresAt: null }).success).toBe(true);
  });

  it('từ chối thân rỗng và đổi phạm vi', () => {
    expect(updateAnnouncementSchema.safeParse({}).success).toBe(false);
    expect(updateAnnouncementSchema.safeParse({ branchId: ID }).success).toBe(false);
  });
});

describe('manageQuerySchema', () => {
  it('mặc định tab đang hiển thị, trang 1, 20 bài', () => {
    expect(manageQuerySchema.parse({})).toEqual({ status: 'active', page: 1, pageSize: 20 });
  });
});

describe('phạm vi người đọc / người soạn', () => {
  const now = new Date('2026-12-20T00:00:00Z');

  it('khách nhận bài khách/tất cả; nhân viên (kể cả có thêm vai trò khách) nhận bài nhân viên/tất cả', () => {
    expect(readerAudiences(user([{ role: 'customer', branch: null }]))).toEqual(['customers', 'all']);
    expect(readerAudiences(user([{ role: 'staff', branch: B1 }]))).toEqual(['staff', 'all']);
    expect(
      readerAudiences(
        user([
          { role: 'customer', branch: null },
          { role: 'staff', branch: B1 },
        ]),
      ),
    ).toEqual(['staff', 'all']);
  });

  it('nhân viên chi nhánh bị giới hạn bài toàn chuỗi + chi nhánh mình; chủ chuỗi và khách không bị lọc chi nhánh', () => {
    const branchFilter = (u: AuthUser) => (readerWhere(u, now).AND as object[]).length;
    expect(readerWhere(user([{ role: 'staff', branch: B1 }]), now).AND).toContainEqual({
      OR: [{ branch_id: null }, { branch_id: { in: [B1.id] } }],
    });
    expect(branchFilter(user([{ role: 'owner', branch: null }]))).toBe(4);
    expect(branchFilter(user([{ role: 'customer', branch: null }]))).toBe(4);
  });

  it('lọc theo chi nhánh gồm cả bài toàn chuỗi', () => {
    expect(feedBranchWhere(B2.id)).toEqual({ OR: [{ branch_id: null }, { branch_id: B2.id }] });
    expect(feedBranchWhere(undefined)).toEqual({});
  });

  it('quản lý chi nhánh chỉ quản lý bài chi nhánh mình, không phải vai trò toàn chuỗi', () => {
    const manager = user([
      { role: 'branch_manager', branch: B1 },
      { role: 'staff', branch: B2 },
    ]);
    expect(manageScopeWhere(manager)).toEqual({ branch_id: { in: [B1.id] } });
    expect(isChainManager(manager)).toBe(false);
    expect(isChainManager(user([{ role: 'owner', branch: null }]))).toBe(true);
    expect(isChainManager(user([{ role: 'customer', branch: null }]))).toBe(false);
    expect(manageScopeWhere(user([{ role: 'owner', branch: null }]))).toEqual({});
  });

  it('trạng thái: đã xóa > đã lên lịch > hết hạn > đang hiển thị', () => {
    const hour = 3_600_000;
    const at = (offset: number) => new Date(now.getTime() + offset * hour);
    expect(statusOf({ publish_at: at(-1), expires_at: null, deleted_at: at(-1) }, now)).toBe('deleted');
    expect(statusOf({ publish_at: at(1), expires_at: null, deleted_at: null }, now)).toBe('scheduled');
    expect(statusOf({ publish_at: at(-2), expires_at: at(-1), deleted_at: null }, now)).toBe('expired');
    expect(statusOf({ publish_at: at(-2), expires_at: at(1), deleted_at: null }, now)).toBe('active');
  });
});
