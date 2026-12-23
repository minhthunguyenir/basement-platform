import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuthorizationService } from '@nestjs/authorization';
import { Prisma } from '@prisma/client';
import type { AuthUser, AuthUserRole } from '../auth/auth.types';
import type { RlsContextService } from '../auth/rls-context.service';
import { BranchRolePolicy } from '../authorization/branch-role.policy';
import { MANAGER_ROLES, STAFF_ROLES } from '../authorization/roles';
import { listIdeasWhere, mapIdeaPersistenceError, resolutionUpdateForStatus, visibleIdeasWhere } from './idea-rules';
import {
  createIdeaSchema,
  listIdeasQuerySchema,
  updateIdeaSchema,
  updateIdeaStatusSchema,
} from './ideas.schemas';
import { IdeasService } from './ideas.service';

const ORG_ID = '00000000-0000-4000-a000-000000000001';
const B1 = { id: '00000000-0000-4000-b000-000000000001', code: 'HCM', name: 'Basement TP.HCM' };
const B2 = { id: '00000000-0000-4000-b000-000000000002', code: 'DAD', name: 'Basement Đà Nẵng' };
const IDEA_ID = '00000000-0000-4000-d000-000000000001';
const NOW = new Date('2026-12-23T03:00:00.000Z');

const makeUser = (id: string, roles: AuthUserRole[]): AuthUser => ({
  id,
  organizationId: ORG_ID,
  fullName: 'Test User',
  email: 'test@basement.local',
  phone: null,
  memberCode: 'BSM-TEST',
  roles,
});

const customerUser = makeUser('00000000-0000-4000-c000-000000000011', [{ role: 'customer', branch: null }]);
const staffHcm = makeUser('00000000-0000-4000-c000-000000000003', [{ role: 'staff', branch: B1 }]);
const managerHcm = makeUser('00000000-0000-4000-c000-000000000002', [{ role: 'branch_manager', branch: B1 }]);
const ownerUser = makeUser('00000000-0000-4000-c000-000000000001', [{ role: 'owner', branch: null }]);

describe('ideas schemas', () => {
  it('createIdeaSchema nhận bài chi nhánh hoặc toàn chuỗi (null/bỏ trống)', () => {
    expect(createIdeaSchema.parse({ title: '  Ý tưởng mới  ', body: 'Nội dung' })).toEqual({
      title: 'Ý tưởng mới',
      body: 'Nội dung',
      branchId: null,
    });
    expect(createIdeaSchema.parse({ title: 'A', body: 'B', branchId: B1.id }).branchId).toBe(B1.id);
    expect(createIdeaSchema.parse({ title: 'A', body: 'B', branchId: null }).branchId).toBeNull();
  });

  it.each([
    ['tiêu đề rỗng', { title: '   ', body: 'Nội dung' }],
    ['tiêu đề quá 200 ký tự', { title: 'x'.repeat(201), body: 'Nội dung' }],
    ['nội dung rỗng', { title: 'A', body: '  ' }],
    ['nội dung quá 5000 ký tự', { title: 'A', body: 'x'.repeat(5001) }],
    ['branchId sai UUID', { title: 'A', body: 'B', branchId: 'not-a-uuid' }],
    ['trường lạ status', { title: 'A', body: 'B', status: 'resolved' }],
  ])('createIdeaSchema từ chối: %s', (_name, input) => {
    expect(createIdeaSchema.safeParse(input).success).toBe(false);
  });

  it('updateIdeaSchema chỉ nhận title/body và từ chối thân rỗng hoặc trường lạ', () => {
    expect(updateIdeaSchema.safeParse({ title: 'Mới' }).success).toBe(true);
    expect(updateIdeaSchema.safeParse({ body: 'Nội dung mới' }).success).toBe(true);
    expect(updateIdeaSchema.safeParse({}).success).toBe(false);
    expect(updateIdeaSchema.safeParse({ branchId: B1.id }).success).toBe(false);
    expect(updateIdeaSchema.safeParse({ status: 'reviewing' }).success).toBe(false);
  });

  it('updateIdeaStatusSchema chỉ nhận 4 trạng thái hợp lệ', () => {
    for (const status of ['pending', 'reviewing', 'resolved', 'rejected']) {
      expect(updateIdeaStatusSchema.safeParse({ status }).success).toBe(true);
    }
    expect(updateIdeaStatusSchema.safeParse({ status: 'approved' }).success).toBe(false);
    expect(updateIdeaStatusSchema.safeParse({}).success).toBe(false);
  });

  it('listIdeasQuerySchema mặc định includeDeleted=false, parse chuỗi true/false đúng và hỗ trợ branchId=chain|null|uuid', () => {
    expect(listIdeasQuerySchema.parse({})).toEqual({ includeDeleted: false, page: 1, pageSize: 20 });
    expect(listIdeasQuerySchema.parse({ includeDeleted: 'false' }).includeDeleted).toBe(false);
    expect(listIdeasQuerySchema.parse({ includeDeleted: 'true' }).includeDeleted).toBe(true);
    expect(listIdeasQuerySchema.parse({ branchId: 'chain', status: 'pending' })).toMatchObject({
      branchId: 'chain',
      status: 'pending',
    });
    expect(listIdeasQuerySchema.parse({ branchId: 'null' }).branchId).toBe('null');
    expect(listIdeasQuerySchema.parse({ branchId: B1.id }).branchId).toBe(B1.id);
    expect(listIdeasQuerySchema.safeParse({ branchId: 'invalid' }).success).toBe(false);
    expect(listIdeasQuerySchema.safeParse({ status: 'invalid' }).success).toBe(false);
  });
});

describe('idea-rules', () => {
  it('resolutionUpdateForStatus khớp chk_ideas_resolved và chk_ideas_unresolved cho cả 4 trạng thái', () => {
    expect(resolutionUpdateForStatus('resolved', managerHcm.id, NOW)).toEqual({
      status: 'resolved',
      resolved_by: managerHcm.id,
      resolved_at: NOW,
    });
    for (const status of ['pending', 'reviewing', 'rejected'] as const) {
      expect(resolutionUpdateForStatus(status, managerHcm.id, NOW)).toEqual({
        status,
        resolved_by: null,
        resolved_at: null,
      });
    }
  });

  it('listIdeasWhere xây điều kiện lọc chuẩn', () => {
    expect(listIdeasWhere(listIdeasQuerySchema.parse({}))).toEqual({ deleted_at: null });
    expect(listIdeasWhere(listIdeasQuerySchema.parse({ includeDeleted: 'true', branchId: 'chain' }))).toEqual({
      branch_id: null,
    });
    expect(listIdeasWhere(listIdeasQuerySchema.parse({ branchId: B1.id, status: 'reviewing' }))).toEqual({
      status: 'reviewing',
      branch_id: B1.id,
      deleted_at: null,
    });
  });

  it('visibleIdeasWhere phản chiếu org_isolation + ideas_select cho owner, branch_manager, multi-branch, staff và customer', () => {
    // customer (không có STAFF_ROLES) -> fail-closed
    expect(visibleIdeasWhere(customerUser)).toEqual({ id: { in: [] } });

    // owner (quản lý toàn chuỗi) -> chỉ lọc organization_id
    expect(visibleIdeasWhere(ownerUser)).toEqual({
      AND: [{ organization_id: ORG_ID }],
    });

    // branch_manager HCM -> xem toàn chuỗi + HCM; chỉ quản lý HCM (không quản lý branch_id = null)
    expect(visibleIdeasWhere(managerHcm)).toEqual({
      AND: [
        { organization_id: ORG_ID },
        { OR: [{ branch_id: null }, { branch_id: { in: [B1.id] } }] },
        {
          OR: [
            { branch_id: { in: [B1.id] } },
            { deleted_at: null, OR: [{ status: { not: 'pending' } }, { author_id: managerHcm.id }] },
          ],
        },
      ],
    });

    // Người dùng nhiều chi nhánh (branch_manager HCM + staff DAD)
    const multiBranchUser = makeUser('00000000-0000-4000-c000-000000000099', [
      { role: 'branch_manager', branch: B1 },
      { role: 'staff', branch: B2 },
    ]);
    expect(visibleIdeasWhere(multiBranchUser)).toEqual({
      AND: [
        { organization_id: ORG_ID },
        { OR: [{ branch_id: null }, { branch_id: { in: [B1.id, B2.id] } }] },
        {
          OR: [
            { branch_id: { in: [B1.id] } },
            { deleted_at: null, OR: [{ status: { not: 'pending' } }, { author_id: multiBranchUser.id }] },
          ],
        },
      ],
    });

    // staff HCM -> luôn ép deleted_at: null và chỉ thấy bài không pending hoặc của chính mình
    expect(visibleIdeasWhere(staffHcm)).toEqual({
      AND: [
        { organization_id: ORG_ID },
        { OR: [{ branch_id: null }, { branch_id: { in: [B1.id] } }] },
        { deleted_at: null, OR: [{ status: { not: 'pending' } }, { author_id: staffHcm.id }] },
      ],
    });
  });

  it('mapIdeaPersistenceError ánh xạ lỗi RLS/CHECK/Prisma về 403/400/404/409', () => {
    const rlsErr = new Prisma.PrismaClientKnownRequestError('RLS denied', {
      code: 'P2010',
      clientVersion: 'test',
      meta: { code: '42501' },
    });
    const checkErr = new Prisma.PrismaClientKnownRequestError('Check failed', {
      code: 'P2010',
      clientVersion: 'test',
      meta: { code: '23514' },
    });
    const notFoundErr = new Prisma.PrismaClientKnownRequestError('Not found', {
      code: 'P2025',
      clientVersion: 'test',
    });
    const uniqueErr = new Prisma.PrismaClientKnownRequestError('Unique', {
      code: 'P2002',
      clientVersion: 'test',
    });

    expect(() => mapIdeaPersistenceError(rlsErr)).toThrow(ForbiddenException);
    expect(() => mapIdeaPersistenceError(checkErr)).toThrow(BadRequestException);
    expect(() => mapIdeaPersistenceError(notFoundErr)).toThrow(NotFoundException);
    expect(() => mapIdeaPersistenceError(uniqueErr)).toThrow(ConflictException);
  });
});

describe('IdeasService & role authorization', () => {
  const policy = new BranchRolePolicy();

  const makeService = (tx: Record<string, unknown>) => {
    const rls = {
      run: jest.fn((cb: (client: unknown) => Promise<unknown>) => cb(tx)),
    } as unknown as RlsContextService;
    const authorization = {
      authorize: jest.fn((_policy: unknown, _action: string, user: AuthUser, roles: readonly string[], branchId?: string) => {
        policy.has(user, roles as typeof STAFF_ROLES, branchId);
        return Promise.resolve(true);
      }),
    } as unknown as AuthorizationService;
    return { service: new IdeasService(rls, authorization), rls, authorization };
  };

  const sampleRow = (overrides: Record<string, unknown> = {}) => ({
    id: IDEA_ID,
    branch_id: B1.id,
    author_id: staffHcm.id,
    title: 'Thêm ổ cắm',
    body: 'Cần thêm ổ cắm',
    status: 'pending' as const,
    resolved_at: null,
    deleted_at: null,
    created_at: NOW,
    updated_at: NOW,
    branches: B1,
    users_ideas_author_id_organization_idTousers: { id: staffHcm.id, full_name: 'Nhân viên HCM', member_code: 'BSM-0003' },
    users_ideas_resolved_by_organization_idTousers: null,
    users_ideas_deleted_by_organization_idTousers: null,
    ...overrides,
  });

  it('BranchRolePolicy chặn customer ở STAFF_ROLES và chặn staff ở MANAGER_ROLES', () => {
    expect(() => policy.has(customerUser, STAFF_ROLES)).toThrow(ForbiddenException);
    expect(() => policy.has(staffHcm, MANAGER_ROLES)).toThrow(ForbiddenException);
    expect(policy.has(staffHcm, STAFF_ROLES, B1.id)).toBe(true);
    expect(() => policy.has(staffHcm, STAFF_ROLES, B2.id)).toThrow(ForbiddenException);
  });

  it('create ép status=pending, author_id=user.id, deleted_at=null và chặn sai chi nhánh', async () => {
    const tx = {
      branches: { findFirst: jest.fn().mockResolvedValue({ id: B1.id }) },
      ideas: { create: jest.fn().mockResolvedValue(sampleRow()) },
    };
    const { service } = makeService(tx);

    const created = await service.create(staffHcm, { title: 'Thêm ổ cắm', body: 'Cần thêm ổ cắm', branchId: B1.id });
    expect(created.status).toBe('pending');
    expect(tx.ideas.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organization_id: ORG_ID,
          branch_id: B1.id,
          author_id: staffHcm.id,
          status: 'pending',
          resolved_by: null,
          resolved_at: null,
          deleted_at: null,
          deleted_by: null,
        }),
      }),
    );

    await expect(service.create(staffHcm, { title: 'A', body: 'B', branchId: B2.id })).rejects.toThrow(ForbiddenException);
  });

  it('update chặn người không phải tác giả (403) và bài không còn pending / đã xóa (409)', async () => {
    const tx = {
      ideas: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
    };
    const { service } = makeService(tx);

    tx.ideas.findFirst.mockResolvedValueOnce({ id: IDEA_ID, author_id: staffHcm.id, status: 'pending', deleted_at: null });
    await expect(service.update(managerHcm, IDEA_ID, { title: 'Sửa' })).rejects.toThrow(ForbiddenException);

    tx.ideas.findFirst.mockResolvedValueOnce({ id: IDEA_ID, author_id: staffHcm.id, status: 'reviewing', deleted_at: null });
    await expect(service.update(staffHcm, IDEA_ID, { title: 'Sửa' })).rejects.toThrow(ConflictException);

    tx.ideas.findFirst.mockResolvedValueOnce({ id: IDEA_ID, author_id: staffHcm.id, status: 'pending', deleted_at: NOW });
    await expect(service.update(staffHcm, IDEA_ID, { title: 'Sửa' })).rejects.toThrow(ConflictException);
  });

  it('updateStatus gán resolved_by/resolved_at khi resolved, reset null khi chuyển về reviewing/rejected và chặn manager chi nhánh sửa bài toàn chuỗi', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ now: NOW }]),
      ideas: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
    };
    const { service } = makeService(tx);

    // Chuyển sang resolved -> gán resolved_by & resolved_at
    tx.ideas.findFirst.mockResolvedValueOnce({ id: IDEA_ID, branch_id: B1.id, status: 'reviewing', deleted_at: null });
    tx.ideas.update.mockResolvedValueOnce(
      sampleRow({
        status: 'resolved',
        resolved_at: NOW,
        users_ideas_resolved_by_organization_idTousers: { id: managerHcm.id, full_name: 'Quản lý HCM', member_code: 'BSM-0002' },
      }),
    );
    const resolved = await service.updateStatus(managerHcm, IDEA_ID, { status: 'resolved' });
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolvedBy?.id).toBe(managerHcm.id);
    expect(resolved.resolvedAt).toBe(NOW.toISOString());
    expect(tx.ideas.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { status: 'resolved', resolved_by: managerHcm.id, resolved_at: NOW },
      }),
    );

    // Chuyển từ resolved sang rejected -> reset resolved_by & resolved_at về null
    tx.ideas.findFirst.mockResolvedValueOnce({ id: IDEA_ID, branch_id: B1.id, status: 'resolved', deleted_at: null });
    tx.ideas.update.mockResolvedValueOnce(sampleRow({ status: 'rejected', resolved_at: null }));
    const rejected = await service.updateStatus(managerHcm, IDEA_ID, { status: 'rejected' });
    expect(rejected.status).toBe('rejected');
    expect(rejected.resolvedBy).toBeNull();
    expect(rejected.resolvedAt).toBeNull();
    expect(tx.ideas.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { status: 'rejected', resolved_by: null, resolved_at: null },
      }),
    );

    // Quản lý chi nhánh không duyệt được bài toàn chuỗi (branch_id = null)
    tx.ideas.findFirst.mockResolvedValueOnce({ id: IDEA_ID, branch_id: null, status: 'pending', deleted_at: null });
    await expect(service.updateStatus(managerHcm, IDEA_ID, { status: 'reviewing' })).rejects.toThrow(ForbiddenException);

    // Chủ chuỗi duyệt được bài toàn chuỗi
    tx.ideas.findFirst.mockResolvedValueOnce({ id: IDEA_ID, branch_id: null, status: 'pending', deleted_at: null });
    tx.ideas.update.mockResolvedValueOnce(sampleRow({ branch_id: null, branches: null, status: 'reviewing' }));
    const chainReviewed = await service.updateStatus(ownerUser, IDEA_ID, { status: 'reviewing' });
    expect(chainReviewed.status).toBe('reviewing');
  });

  it('list luôn ghép visibleIdeasWhere ngay cả khi staff truyền includeDeleted=true', async () => {
    const tx = {
      ideas: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const { service } = makeService(tx);

    const query = listIdeasQuerySchema.parse({ includeDeleted: 'true' });
    await service.list(staffHcm, query);

    expect(tx.ideas.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [visibleIdeasWhere(staffHcm), {}],
        },
      }),
    );
  });

  it('remove gán deleted_at/deleted_by và idempotent khi bài đã xóa mềm', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ now: NOW }]),
      ideas: {
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: IDEA_ID }),
      },
    };
    const { service } = makeService(tx);

    tx.ideas.findFirst.mockResolvedValueOnce({ id: IDEA_ID, branch_id: B1.id, status: 'pending', deleted_at: null });
    await service.remove(managerHcm, IDEA_ID);
    expect(tx.ideas.update).toHaveBeenCalledWith({
      where: { id: IDEA_ID },
      data: { deleted_at: NOW, deleted_by: managerHcm.id },
      select: { id: true },
    });

    tx.ideas.update.mockClear();
    tx.ideas.findFirst.mockResolvedValueOnce({ id: IDEA_ID, branch_id: B1.id, status: 'pending', deleted_at: NOW });
    await service.remove(managerHcm, IDEA_ID);
    expect(tx.ideas.update).not.toHaveBeenCalled();
  });
});
