import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { RlsContextService } from '../auth/rls-context.service';
import { BranchRolePolicy } from '../authorization/branch-role.policy';
import { MANAGER_ROLES, STAFF_ROLES } from '../authorization/roles';
import {
  isChainManager,
  listIdeasWhere,
  mapIdeaPersistenceError,
  resolutionUpdateForStatus,
  visibleIdeasWhere,
} from './idea-rules';
import type { CreateIdeaDto, IdeaStatus, ListIdeasQuery, UpdateIdeaDto, UpdateIdeaStatusDto } from './ideas.schemas';

type Tx = Prisma.TransactionClient;

export interface IdeaBranchRef {
  id: string;
  code: string;
  name: string;
}

export interface IdeaUserRef {
  id: string;
  fullName: string | null;
  memberCode: string;
}

export interface IdeaView {
  id: string;
  title: string;
  body: string;
  status: IdeaStatus;
  /** null = toàn chuỗi */
  branch: IdeaBranchRef | null;
  author: IdeaUserRef;
  resolvedBy: IdeaUserRef | null;
  resolvedAt: string | null;
  deletedBy: IdeaUserRef | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaPage {
  items: IdeaView[];
  total: number;
  page: number;
  pageSize: number;
}

const branchSelect = { select: { id: true, code: true, name: true } } as const;
const userSelect = { select: { id: true, full_name: true, member_code: true } } as const;

const ideaSelect = {
  id: true,
  branch_id: true,
  author_id: true,
  title: true,
  body: true,
  status: true,
  resolved_at: true,
  deleted_at: true,
  created_at: true,
  updated_at: true,
  branches: branchSelect,
  users_ideas_author_id_organization_idTousers: userSelect,
  users_ideas_resolved_by_organization_idTousers: userSelect,
  users_ideas_deleted_by_organization_idTousers: userSelect,
} satisfies Prisma.ideasSelect;

type IdeaRow = Prisma.ideasGetPayload<{ select: typeof ideaSelect }>;

function toUserRef(user: { id: string; full_name: string | null; member_code: string } | null): IdeaUserRef | null {
  if (!user) {
    return null;
  }
  return { id: user.id, fullName: user.full_name, memberCode: user.member_code };
}

function toIdeaView(row: IdeaRow): IdeaView {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    status: row.status,
    branch: row.branches,
    author: toUserRef(row.users_ideas_author_id_organization_idTousers)!,
    resolvedBy: toUserRef(row.users_ideas_resolved_by_organization_idTousers),
    resolvedAt: row.resolved_at?.toISOString() ?? null,
    deletedBy: toUserRef(row.users_ideas_deleted_by_organization_idTousers),
    deletedAt: row.deleted_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const NOT_FOUND = 'Không tìm thấy bài ý tưởng.';

/**
 * I. Bảng ý tưởng nhân viên (4 trạng thái: pending, reviewing, resolved, rejected; xóa mềm).
 *
 * - Khách hàng bị chặn ở cả guard và RLS.
 * - Mọi truy vấn chạy trong ngữ cảnh RLS (`RlsContextService`); service kiểm tra trước điều kiện
 *   nghiệp vụ để trả mã lỗi 403/404/409 rõ ràng.
 */
@Injectable()
export class IdeasService {
  constructor(
    private readonly rls: RlsContextService,
    private readonly authorization: AuthorizationService,
  ) {}

  list(user: AuthUser, query: ListIdeasQuery): Promise<IdeaPage> {
    return this.runGuarded((tx) => this.listInTx(tx, user, query));
  }

  private async listInTx(tx: Tx, user: AuthUser, query: ListIdeasQuery): Promise<IdeaPage> {
    const where: Prisma.ideasWhereInput = { AND: [visibleIdeasWhere(user), listIdeasWhere(query)] };
    const rows = await tx.ideas.findMany({
      where,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: ideaSelect,
    });
    const total = await tx.ideas.count({ where });
    return {
      items: rows.map(toIdeaView),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  findOne(user: AuthUser, id: string): Promise<IdeaView> {
    return this.runGuarded(async (tx) => {
      const row = await tx.ideas.findFirst({
        where: { AND: [{ id }, visibleIdeasWhere(user)] },
        select: ideaSelect,
      });
      if (!row) {
        throw new NotFoundException(NOT_FOUND);
      }
      return toIdeaView(row);
    });
  }

  async create(user: AuthUser, dto: CreateIdeaDto): Promise<IdeaView> {
    const branchId = dto.branchId ?? null;
    if (branchId !== null) {
      await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, branchId);
    }
    return this.runGuarded(async (tx) => {
      if (branchId !== null) {
        const branch = await tx.branches.findFirst({
          where: { id: branchId, organization_id: user.organizationId, deleted_at: null },
          select: { id: true },
        });
        if (!branch) {
          throw new NotFoundException('Không tìm thấy chi nhánh.');
        }
      }
      const row = await tx.ideas.create({
        data: {
          organization_id: user.organizationId,
          branch_id: branchId,
          author_id: user.id,
          title: dto.title,
          body: dto.body,
          status: 'pending',
          resolved_by: null,
          resolved_at: null,
          deleted_at: null,
          deleted_by: null,
        },
        select: ideaSelect,
      });
      return toIdeaView(row);
    });
  }

  update(user: AuthUser, id: string, dto: UpdateIdeaDto): Promise<IdeaView> {
    return this.runGuarded(async (tx) => {
      const current = await tx.ideas.findFirst({
        where: { AND: [{ id }, visibleIdeasWhere(user)] },
        select: { id: true, author_id: true, status: true, deleted_at: true },
      });
      if (!current) {
        throw new NotFoundException(NOT_FOUND);
      }
      if (current.author_id !== user.id) {
        throw new ForbiddenException('Chỉ tác giả mới có thể chỉnh sửa bài ý tưởng của mình.');
      }
      if (current.deleted_at !== null) {
        throw new ConflictException('Bài ý tưởng đã bị xóa, không thể chỉnh sửa.');
      }
      if (current.status !== 'pending') {
        throw new ConflictException('Chỉ có thể chỉnh sửa bài ý tưởng khi đang ở trạng thái chờ duyệt (pending).');
      }
      const row = await tx.ideas.update({
        where: { id },
        data: {
          title: dto.title,
          body: dto.body,
        },
        select: ideaSelect,
      });
      return toIdeaView(row);
    });
  }

  updateStatus(user: AuthUser, id: string, dto: UpdateIdeaStatusDto): Promise<IdeaView> {
    return this.runGuarded(async (tx) => {
      const current = await this.loadForModerator(tx, user, id);
      if (current.deleted_at !== null) {
        throw new ConflictException('Bài ý tưởng đã bị xóa, không thể đổi trạng thái.');
      }
      if (current.status === dto.status) {
        const unchanged = await tx.ideas.findFirst({
          where: { id, organization_id: user.organizationId },
          select: ideaSelect,
        });
        if (!unchanged) {
          throw new NotFoundException(NOT_FOUND);
        }
        return toIdeaView(unchanged);
      }
      const now = await dbNow(tx);
      const row = await tx.ideas.update({
        where: { id },
        data: resolutionUpdateForStatus(dto.status, user.id, now),
        select: ideaSelect,
      });
      return toIdeaView(row);
    });
  }

  /** Xóa mềm bài ý tưởng (idempotent nếu bài đã xóa mềm trước đó). */
  remove(user: AuthUser, id: string): Promise<void> {
    return this.runGuarded(async (tx) => {
      const current = await this.loadForModerator(tx, user, id);
      if (current.deleted_at !== null) {
        return;
      }
      await tx.ideas.update({
        where: { id },
        data: {
          deleted_at: await dbNow(tx),
          deleted_by: user.id,
        },
        select: { id: true },
      });
    });
  }

  private async loadForModerator(tx: Tx, user: AuthUser, id: string) {
    const row = await tx.ideas.findFirst({
      where: { AND: [{ id }, visibleIdeasWhere(user)] },
      select: { id: true, branch_id: true, status: true, deleted_at: true },
    });
    if (!row) {
      throw new NotFoundException(NOT_FOUND);
    }
    await this.assertCanModerate(user, row.branch_id);
    return row;
  }

  private async assertCanModerate(user: AuthUser, branchId: string | null): Promise<void> {
    if (branchId === null) {
      if (!isChainManager(user)) {
        throw new ForbiddenException('Chỉ chủ chuỗi hoặc quản lý toàn chuỗi mới duyệt, xóa được bài ý tưởng toàn chuỗi.');
      }
      return;
    }
    await this.authorization.authorize(BranchRolePolicy, 'has', user, MANAGER_ROLES, branchId);
  }

  private async runGuarded<T>(callback: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.rls.run(callback);
    } catch (error) {
      mapIdeaPersistenceError(error);
    }
  }
}

async function dbNow(tx: Tx): Promise<Date> {
  const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
  return now;
}
