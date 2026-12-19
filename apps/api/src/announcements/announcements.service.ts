import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import type { Prisma } from '@prisma/client';
import { RlsContextService } from '../auth/rls-context.service';
import type { AuthUser } from '../auth/auth.types';
import { BranchRolePolicy } from '../authorization/branch-role.policy';
import { MANAGER_ROLES } from '../authorization/roles';
import {
  FEED_ORDER,
  feedBranchWhere,
  isChainManager,
  manageScopeWhere,
  readerWhere,
  statusOf,
  statusWhere,
} from './announcement-scope';
import type {
  Audience,
  AnnouncementStatus,
  CreateAnnouncementDto,
  FeedQuery,
  ManageQuery,
  UpdateAnnouncementDto,
} from './announcements.schemas';

type Tx = Prisma.TransactionClient;

export interface BranchRef {
  id: string;
  code: string;
  name: string;
}

/** Một thông báo trên bảng tin của người đọc. */
export interface AnnouncementView {
  id: string;
  title: string;
  body: string;
  audience: Audience;
  /** null = toàn chuỗi */
  branch: BranchRef | null;
  publishAt: string;
  expiresAt: string | null;
  isPinned: boolean;
  /** Thời điểm người đang đăng nhập đánh dấu đã đọc; null = chưa đọc. */
  readAt: string | null;
}

export interface FeedPage {
  items: AnnouncementView[];
  total: number;
  page: number;
  pageSize: number;
  /** Số bài chưa đọc trong mọi bài người này đang thấy (không theo bộ lọc chi nhánh). */
  unreadCount: number;
}

/** Một thông báo trên trang quản lý của người soạn. */
export interface ManagedAnnouncementView extends Omit<AnnouncementView, 'readAt'> {
  status: AnnouncementStatus;
  readCount: number;
  createdBy: { id: string; fullName: string | null };
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ManagePage {
  items: ManagedAnnouncementView[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AnnouncementReaderView {
  userId: string;
  fullName: string | null;
  memberCode: string;
  readAt: string;
}

const branchSelect = { select: { id: true, code: true, name: true } } as const;

const managedSelect = {
  id: true,
  branch_id: true,
  title: true,
  body: true,
  audience: true,
  publish_at: true,
  expires_at: true,
  is_pinned: true,
  created_at: true,
  updated_at: true,
  deleted_at: true,
  branches: branchSelect,
  users: { select: { id: true, full_name: true } },
  _count: { select: { announcement_reads: true } },
} satisfies Prisma.announcementsSelect;

type ManagedRow = Prisma.announcementsGetPayload<{ select: typeof managedSelect }>;

function toManagedView(row: ManagedRow, now: Date): ManagedAnnouncementView {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    audience: row.audience,
    branch: row.branches,
    publishAt: row.publish_at.toISOString(),
    expiresAt: row.expires_at?.toISOString() ?? null,
    isPinned: row.is_pinned,
    status: statusOf(row, now),
    readCount: row._count.announcement_reads,
    createdBy: { id: row.users.id, fullName: row.users.full_name },
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    deletedAt: row.deleted_at?.toISOString() ?? null,
  };
}

const NOT_FOUND = 'Không tìm thấy thông báo.';
const EXPIRY_ORDER = 'Thời điểm hết hạn phải sau thời điểm đăng.';

/**
 * H. Thông báo theo đối tượng (khách / nhân viên / tất cả) và phạm vi (một chi nhánh / toàn chuỗi).
 *
 * Người đọc: mọi người đã đăng nhập; RLS quyết định bài nào thấy, API lọc thêm điều kiện người đọc (xem
 * readerWhere). Người soạn: chủ chuỗi và quản lý chi nhánh; bài toàn chuỗi chỉ vai trò toàn chuỗi soạn được.
 * Không xóa cứng: xóa mềm bằng deleted_at. Đã đọc chỉ ghi thêm, không có "đánh dấu chưa đọc".
 */
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly rls: RlsContextService,
    private readonly authorization: AuthorizationService,
  ) {}

  // -------------------------------------------------------------------- Người đọc

  feed(user: AuthUser, query: FeedQuery): Promise<FeedPage> {
    return this.rls.run(async (tx) => {
      const now = await dbNow(tx);
      const visible = readerWhere(user, now);
      const where: Prisma.announcementsWhereInput = { AND: [visible, feedBranchWhere(query.branchId)] };
      const rows = await tx.announcements.findMany({
        where,
        orderBy: FEED_ORDER,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          title: true,
          body: true,
          audience: true,
          publish_at: true,
          expires_at: true,
          is_pinned: true,
          branches: branchSelect,
          announcement_reads: { where: { user_id: user.id }, select: { created_at: true }, take: 1 },
        },
      });
      const total = await tx.announcements.count({ where });
      const unreadCount = await tx.announcements.count({
        where: { AND: [visible, { announcement_reads: { none: { user_id: user.id } } }] },
      });
      return {
        items: rows.map((row) => ({
          id: row.id,
          title: row.title,
          body: row.body,
          audience: row.audience,
          branch: row.branches,
          publishAt: row.publish_at.toISOString(),
          expiresAt: row.expires_at?.toISOString() ?? null,
          isPinned: row.is_pinned,
          readAt: row.announcement_reads[0]?.created_at.toISOString() ?? null,
        })),
        total,
        page: query.page,
        pageSize: query.pageSize,
        unreadCount,
      };
    });
  }

  /** Đánh dấu đã đọc; gọi lại nhiều lần không lỗi. Bài người đọc không thấy (kể cả chưa đăng, hết hạn): 404. */
  markRead(user: AuthUser, id: string): Promise<void> {
    return this.rls.run(async (tx) => {
      const now = await dbNow(tx);
      const found = await tx.announcements.findFirst({
        where: { AND: [{ id }, readerWhere(user, now)] },
        select: { id: true },
      });
      if (!found) {
        throw new NotFoundException(NOT_FOUND);
      }
      await tx.announcement_reads.createMany({
        data: [{ organization_id: user.organizationId, announcement_id: id, user_id: user.id }],
        skipDuplicates: true,
      });
    });
  }

  /** Đánh dấu đã đọc mọi bài người này đang thấy. Trả số bài vừa đánh dấu. */
  markAllRead(user: AuthUser): Promise<{ marked: number }> {
    return this.rls.run(async (tx) => {
      const now = await dbNow(tx);
      const unread = await tx.announcements.findMany({
        where: { AND: [readerWhere(user, now), { announcement_reads: { none: { user_id: user.id } } }] },
        select: { id: true },
      });
      if (unread.length === 0) {
        return { marked: 0 };
      }
      const { count } = await tx.announcement_reads.createMany({
        data: unread.map((row) => ({ organization_id: user.organizationId, announcement_id: row.id, user_id: user.id })),
        skipDuplicates: true,
      });
      return { marked: count };
    });
  }

  // -------------------------------------------------------------------- Người soạn

  listManaged(user: AuthUser, query: ManageQuery): Promise<ManagePage> {
    return this.rls.run(async (tx) => {
      const now = await dbNow(tx);
      const where: Prisma.announcementsWhereInput = { AND: [manageScopeWhere(user), statusWhere(query.status, now)] };
      const rows = await tx.announcements.findMany({
        where,
        orderBy: FEED_ORDER,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: managedSelect,
      });
      const total = await tx.announcements.count({ where });
      return { items: rows.map((row) => toManagedView(row, now)), total, page: query.page, pageSize: query.pageSize };
    });
  }

  async create(user: AuthUser, dto: CreateAnnouncementDto): Promise<ManagedAnnouncementView> {
    await this.assertCanManage(user, dto.branchId);
    return this.rls.run(async (tx) => {
      const now = await dbNow(tx);
      if (dto.branchId) {
        const branch = await tx.branches.findFirst({ where: { id: dto.branchId, deleted_at: null }, select: { id: true } });
        if (!branch) {
          throw new NotFoundException('Không tìm thấy chi nhánh.');
        }
      }
      const publishAt = dto.publishAt ?? now;
      if (dto.expiresAt && dto.expiresAt <= publishAt) {
        throw new BadRequestException(EXPIRY_ORDER);
      }
      const row = await tx.announcements.create({
        data: {
          organization_id: user.organizationId,
          branch_id: dto.branchId,
          audience: dto.audience,
          title: dto.title,
          body: dto.body,
          publish_at: publishAt,
          expires_at: dto.expiresAt ?? null,
          is_pinned: dto.isPinned,
          created_by: user.id,
        },
        select: managedSelect,
      });
      return toManagedView(row, now);
    });
  }

  update(user: AuthUser, id: string, dto: UpdateAnnouncementDto): Promise<ManagedAnnouncementView> {
    return this.rls.run(async (tx) => {
      const now = await dbNow(tx);
      const current = await this.loadForManager(tx, user, id);
      if (current.deleted_at) {
        throw new NotFoundException('Thông báo đã bị xóa.');
      }
      const publishAt = dto.publishAt ?? current.publish_at;
      const expiresAt = dto.expiresAt === undefined ? current.expires_at : dto.expiresAt;
      if (expiresAt && expiresAt <= publishAt) {
        throw new BadRequestException(EXPIRY_ORDER);
      }
      const row = await tx.announcements.update({
        where: { id },
        data: {
          title: dto.title,
          body: dto.body,
          audience: dto.audience,
          publish_at: dto.publishAt,
          expires_at: dto.expiresAt,
          is_pinned: dto.isPinned,
        },
        select: managedSelect,
      });
      return toManagedView(row, now);
    });
  }

  /** Xóa mềm (không có quyền DELETE ở DB). Người đọc không còn thấy; trang quản lý xem ở tab "Đã xóa". */
  remove(user: AuthUser, id: string): Promise<void> {
    return this.rls.run(async (tx) => {
      const current = await this.loadForManager(tx, user, id);
      if (current.deleted_at) {
        throw new NotFoundException('Thông báo đã bị xóa.');
      }
      await tx.announcements.update({ where: { id }, data: { deleted_at: await dbNow(tx) }, select: { id: true } });
    });
  }

  /** Ai đã đọc (mới nhất trước). Xem được cả bài đã xóa hoặc hết hạn trong phạm vi mình. */
  readers(user: AuthUser, id: string): Promise<AnnouncementReaderView[]> {
    return this.rls.run(async (tx) => {
      await this.loadForManager(tx, user, id);
      const rows = await tx.announcement_reads.findMany({
        where: { announcement_id: id },
        orderBy: { created_at: 'desc' },
        select: { created_at: true, users: { select: { id: true, full_name: true, member_code: true } } },
      });
      return rows.map((row) => ({
        userId: row.users.id,
        fullName: row.users.full_name,
        memberCode: row.users.member_code,
        readAt: row.created_at.toISOString(),
      }));
    });
  }

  /**
   * Tải bài theo id rồi kiểm tra quyền theo chi nhánh của bài (recordBranch). Bài RLS không cho thấy: 404.
   * Quản lý chi nhánh vẫn thấy bài toàn chuỗi dành cho nhân viên (qua policy người đọc) nhưng không sửa được: 403.
   */
  private async loadForManager(tx: Tx, user: AuthUser, id: string) {
    const row = await tx.announcements.findFirst({
      where: { id },
      select: { id: true, branch_id: true, publish_at: true, expires_at: true, deleted_at: true },
    });
    if (!row) {
      throw new NotFoundException(NOT_FOUND);
    }
    await this.assertCanManage(user, row.branch_id);
    return row;
  }

  /** Quản lý chi nhánh `branchId`; null (toàn chuỗi) thì cần vai trò quản lý toàn chuỗi. RLS kiểm tra lại. */
  private async assertCanManage(user: AuthUser, branchId: string | null): Promise<void> {
    if (branchId === null) {
      if (!isChainManager(user)) {
        throw new ForbiddenException('Chỉ chủ chuỗi hoặc quản lý toàn chuỗi mới soạn, sửa được thông báo toàn chuỗi.');
      }
      return;
    }
    await this.authorization.authorize(BranchRolePolicy, 'has', user, MANAGER_ROLES, branchId);
  }
}

async function dbNow(tx: Tx): Promise<Date> {
  const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
  return now;
}
