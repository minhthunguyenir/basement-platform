import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUsersService } from '../auth/auth-users.service';
import type { AuthUser } from '../auth/auth.types';
import { EmbeddingService, toVectorLiteral } from './embedding.service';
import type {
  AiSearchQueryDto,
  CreateBookCopyDto,
  CreateBookDto,
  ListBooksQueryDto,
  UpdateBookCopyDto,
  UpdateBookDto,
} from './books.schemas';

const DEFAULT_VECTOR_MAX_DISTANCE = 0.36;

function resolveVectorMaxDistance(): number {
  const raw = process.env.VECTOR_MAX_DISTANCE?.trim();
  if (!raw) return DEFAULT_VECTOR_MAX_DISTANCE;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 2) {
    return DEFAULT_VECTOR_MAX_DISTANCE;
  }
  return parsed;
}

@Injectable()
export class BooksService {
  private readonly logger = new Logger(BooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authUsers: AuthUsersService,
    private readonly embeddings: EmbeddingService,
  ) {}

  /** Sinh & lưu embedding cho đầu sách. Không bao giờ throw. */
  private async refreshEmbedding(user: AuthUser, bookId: string): Promise<void> {
    try {
      const book = await this.prisma.withContext(
        { organizationId: user.organizationId, userId: user.id },
        (tx) =>
          tx.books.findFirst({
            where: { id: bookId, organization_id: user.organizationId, deleted_at: null },
            select: { title: true, authors: true, language: true, categories: true, description: true },
          }),
      );
      if (!book) return;
      const vector = await this.embeddings.embedText(
        this.embeddings.buildBookText(book),
        'RETRIEVAL_DOCUMENT',
      );
      if (!vector) return;
      const literal = toVectorLiteral(vector);
      await this.prisma.withContext(
        { organizationId: user.organizationId, userId: user.id },
        (tx) => tx.$executeRaw`UPDATE books SET embedding = ${literal}::vector WHERE id::text = ${bookId}`,
      );
    } catch (err) {
      this.logger.warn(
        `Không cập nhật được embedding cho sách ${bookId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Hybrid search: nhánh lexical (FTS + trigram) và nhánh vector (pgvector cosine),
   * hợp nhất thứ hạng bằng Reciprocal Rank Fusion (k = 60).
   */
  async aiSearch(user: AuthUser, query: AiSearchQueryDto) {
    const { q, branchId, language, mode, limit } = query;
    const CANDIDATES = 30;
    const RRF_K = 60;

    let queryVector: string | null = null;
    let effectiveMode: 'hybrid' | 'lexical' | 'vector' = mode;
    let fallbackToLexical = false;
    if (mode !== 'lexical') {
      const vec = await this.embeddings.embedText(q, 'RETRIEVAL_QUERY');
      if (vec) {
        queryVector = toVectorLiteral(vec);
      } else {
        effectiveMode = 'lexical';
        fallbackToLexical = true;
      }
    }

    const orgId = user.organizationId;
    const langFilter = language ? Prisma.sql`AND b.language = ${language}` : Prisma.empty;

    return this.prisma.withContext({ organizationId: orgId, userId: user.id }, async (tx) => {
      const lexicalRanks = new Map<string, number>();
      const vectorRanks = new Map<string, number>();

      if (effectiveMode !== 'vector') {
        const rows = await tx.$queryRaw<{ id: string; rank_lexical: number }[]>`
          WITH weighted AS (
            SELECT b.id::text AS id,
              b.title,
              setweight(to_tsvector('simple', coalesce(b.title, '')), 'A')
                || setweight(
                  to_tsvector('simple', coalesce(b.authors, '') || ' ' || coalesce(array_to_string(b.categories, ' '), '')),
                  'B'
                )
                || setweight(to_tsvector('simple', coalesce(b.description, '')), 'D') AS weighted_vec
            FROM books b
            WHERE b.organization_id::text = ${orgId} AND b.deleted_at IS NULL ${langFilter}
          ),
          scored AS (
            SELECT id,
              ts_rank_cd(weighted_vec, plainto_tsquery('simple', ${q})) + similarity(title, ${q}) AS score
            FROM weighted
            WHERE weighted_vec @@ plainto_tsquery('simple', ${q})
              OR similarity(title, ${q}) > 0.3
              OR title ILIKE '%' || ${q} || '%'
          )
          SELECT id, (ROW_NUMBER() OVER (ORDER BY score DESC, id))::int AS rank_lexical
          FROM scored ORDER BY score DESC, id LIMIT ${CANDIDATES}`;
        for (const r of rows) lexicalRanks.set(r.id, Number(r.rank_lexical));
      }

      if (effectiveMode !== 'lexical' && queryVector) {
        const maxDistance = resolveVectorMaxDistance();
        const rows = await tx.$queryRaw<{ id: string; rank_vector: number }[]>`
          SELECT b.id::text AS id,
                 (ROW_NUMBER() OVER (ORDER BY b.embedding <=> ${queryVector}::vector))::int AS rank_vector
          FROM books b
          WHERE b.organization_id::text = ${orgId} AND b.deleted_at IS NULL
            AND b.embedding IS NOT NULL ${langFilter}
            AND (b.embedding <=> ${queryVector}::vector) <= ${maxDistance}
          ORDER BY b.embedding <=> ${queryVector}::vector
          LIMIT ${CANDIDATES}`;
        for (const r of rows) vectorRanks.set(r.id, Number(r.rank_vector));
      }

      const LEXICAL_WEIGHT = 1.0;
      const VECTOR_WEIGHT = 1.5;
      const ids = new Set([...lexicalRanks.keys(), ...vectorRanks.keys()]);
      const fused = [...ids]
        .map((id) => {
          const rl = lexicalRanks.get(id);
          const rv = vectorRanks.get(id);
          const score =
            LEXICAL_WEIGHT * (rl ? 1 / (RRF_K + rl) : 0) +
            VECTOR_WEIGHT * (rv ? 1 / (RRF_K + rv) : 0);
          const matchedBy: 'both' | 'lexical' | 'vector' = rl && rv ? 'both' : rl ? 'lexical' : 'vector';
          return { id, score, matchedBy, rankLexical: rl ?? null, rankVector: rv ?? null };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);

      const books = fused.length
        ? await tx.books.findMany({
            where: { id: { in: fused.map((f) => f.id) }, organization_id: orgId, deleted_at: null },
            include: {
              book_copies: {
                where: { deleted_at: null, ...(branchId ? { branch_id: branchId } : {}) },
                select: {
                  status: true,
                  branches: { select: { id: true, code: true, name: true } },
                },
              },
            },
          })
        : [];
      const byId = new Map(books.map((b) => [b.id, b]));

      const data = fused.flatMap((f) => {
        const book = byId.get(f.id);
        if (!book) return [];
        const { book_copies, ...info } = book;
        const branchMap = new Map<string, { branchId: string; branchCode: string; branchName: string; total: number; available: number }>();
        for (const c of book_copies) {
          const e = branchMap.get(c.branches.id) ?? {
            branchId: c.branches.id,
            branchCode: c.branches.code,
            branchName: c.branches.name,
            total: 0,
            available: 0,
          };
          e.total += 1;
          if (c.status === 'available') e.available += 1;
          branchMap.set(c.branches.id, e);
        }
        return [
          {
            ...info,
            score: f.score,
            matchedBy: f.matchedBy,
            rankLexical: f.rankLexical,
            rankVector: f.rankVector,
            totalCopies: book_copies.length,
            availableCopies: book_copies.filter((c) => c.status === 'available').length,
            // Schema hiện chưa có cột vị trí kệ cho book_copies nên danh sách này rỗng.
            shelfLocations: [] as string[],
            branches: [...branchMap.values()],
          },
        ];
      });

      return {
        data,
        meta: {
          q,
          mode,
          effectiveMode,
          ...(fallbackToLexical ? { fallback: true } : {}),
          total: data.length,
          limit,
        },
      };
    });
  }

  /**
   * Chỉ owner và branch_manager được thêm/sửa/xóa. Staff chỉ được xem.
   * Owner (hoặc vai trò cấp chuỗi) thao tác mọi chi nhánh; branch_manager chỉ trong chi nhánh của mình.
   */
  private async getManagerScope(user: AuthUser) {
    const roles = await this.authUsers.findRoles(user);
    const managerRoles = roles.filter((r) => r.role === 'owner' || r.role === 'branch_manager');
    if (managerRoles.length === 0) {
      throw new ForbiddenException('Chỉ chủ chuỗi hoặc quản lý chi nhánh mới có quyền thêm/sửa/xóa.');
    }
    const isOwner = managerRoles.some((r) => r.role === 'owner');
    const branchIds = new Set(
      managerRoles.flatMap((r) => (r.branch ? [r.branch.id] : [])),
    );
    return { isOwner, branchIds };
  }

  /** Kiểm tra quyền thao tác bản sao tại một chi nhánh. */
  private async assertStaffOrManager(user: AuthUser, targetBranchId?: string) {
    const { isOwner, branchIds } = await this.getManagerScope(user);
    if (isOwner || !targetBranchId) return;
    if (!branchIds.has(targetBranchId)) {
      throw new ForbiddenException('Bạn không có quyền quản lý bản sao tại chi nhánh này.');
    }
  }

  /** Manager chỉ được sửa/xóa đầu sách khi chưa có bản sao ở chi nhánh khác. */
  private async assertCanModifyBook(
    user: AuthUser,
    tx: Prisma.TransactionClient,
    bookId: string,
  ) {
    const { isOwner, branchIds } = await this.getManagerScope(user);
    if (isOwner) return;
    const foreign = await tx.book_copies.count({
      where: {
        book_id: bookId,
        deleted_at: null,
        branch_id: { notIn: Array.from(branchIds) },
      },
    });
    if (foreign > 0) {
      throw new ForbiddenException(
        'Đầu sách đã có bản sao ở chi nhánh khác, chỉ chủ chuỗi mới được sửa/xóa.',
      );
    }
  }

  /** Danh sách đầu sách kèm thống kê số lượng bản sao sẵn có theo từng chi nhánh. */
  async findAll(user: AuthUser, query: ListBooksQueryDto) {
    const { q, category, language, branchId, availableOnly, page, limit } = query;
    const skip = (page - 1) * limit;

    return this.prisma.withContext(
      { organizationId: user.organizationId, userId: user.id },
      async (tx) => {
        const where: Prisma.booksWhereInput = {
          organization_id: user.organizationId,
          deleted_at: null,
          ...(language ? { language } : {}),
          ...(category ? { categories: { has: category } } : {}),
          ...(q
            ? {
                OR: [
                  { title: { contains: q, mode: 'insensitive' } },
                  { authors: { contains: q, mode: 'insensitive' } },
                  { isbn: { contains: q, mode: 'insensitive' } },
                  { description: { contains: q, mode: 'insensitive' } },
                ],
              }
            : {}),
          ...(branchId || availableOnly
            ? {
                book_copies: {
                  some: {
                    deleted_at: null,
                    ...(branchId ? { branch_id: branchId } : {}),
                    ...(availableOnly ? { status: 'available' } : {}),
                  },
                },
              }
            : {}),
        };

        const [total, items] = await Promise.all([
          tx.books.count({ where }),
          tx.books.findMany({
            where,
            skip,
            take: limit,
            orderBy: { created_at: 'desc' },
            include: {
              book_copies: {
                where: {
                  deleted_at: null,
                  ...(branchId ? { branch_id: branchId } : {}),
                },
                select: {
                  id: true,
                  status: true,
                  branch_id: true,
                  branches: { select: { id: true, code: true, name: true } },
                },
              },
            },
          }),
        ]);

        const data = items.map((book) => {
          const branchSummaryMap = new Map<
            string,
            { branchId: string; branchCode: string; branchName: string; total: number; available: number }
          >();

          for (const copy of book.book_copies) {
            const b = copy.branches;
            if (!branchSummaryMap.has(b.id)) {
              branchSummaryMap.set(b.id, {
                branchId: b.id,
                branchCode: b.code,
                branchName: b.name,
                total: 0,
                available: 0,
              });
            }
            const entry = branchSummaryMap.get(b.id)!;
            entry.total += 1;
            if (copy.status === 'available') entry.available += 1;
          }

          const { book_copies, ...bookInfo } = book;
          return {
            ...bookInfo,
            totalCopies: book_copies.length,
            availableCopies: book_copies.filter((c) => c.status === 'available').length,
            branches: Array.from(branchSummaryMap.values()),
          };
        });

        return {
          data,
          meta: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
        };
      },
    );
  }

  /** Chi tiết 1 đầu sách và danh sách toàn bộ bản sao vật lý theo chi nhánh. */
  async findOne(user: AuthUser, bookId: string) {
    return this.prisma.withContext(
      { organizationId: user.organizationId, userId: user.id },
      async (tx) => {
        const book = await tx.books.findFirst({
          where: { id: bookId, organization_id: user.organizationId, deleted_at: null },
          include: {
            book_copies: {
              where: { deleted_at: null },
              orderBy: { barcode: 'asc' },
              include: {
                branches: { select: { id: true, code: true, name: true } },
              },
            },
          },
        });

        if (!book) {
          throw new NotFoundException('Không tìm thấy đầu sách.');
        }

        return book;
      },
    );
  }

  /** Thêm đầu sách mới vào danh mục dùng chung của chuỗi. */
  async create(user: AuthUser, dto: CreateBookDto) {
    await this.getManagerScope(user);

    const book = await this.prisma.withContext(
      { organizationId: user.organizationId, userId: user.id },
      async (tx) => {
        if (dto.isbn) {
          const dup = await tx.books.findFirst({
            where: { organization_id: user.organizationId, isbn: dto.isbn, deleted_at: null },
          });
          if (dup) {
            throw new ConflictException(`Đã tồn tại đầu sách với mã ISBN ${dto.isbn}.`);
          }
        }

        const created = await tx.books.create({
          data: {
            organization_id: user.organizationId,
            title: dto.title,
            authors: dto.authors,
            isbn: dto.isbn ?? null,
            language: dto.language,
            description: dto.description,
            categories: dto.categories,
          },
        });
        return created;
      },
    );
    await this.refreshEmbedding(user, book.id);
    return book;
  }

  /** Cập nhật thông tin đầu sách. */
  async update(user: AuthUser, bookId: string, dto: UpdateBookDto) {
    await this.getManagerScope(user);

    const updated = await this.prisma.withContext(
      { organizationId: user.organizationId, userId: user.id },
      async (tx) => {
        const existing = await tx.books.findFirst({
          where: { id: bookId, organization_id: user.organizationId, deleted_at: null },
        });
        if (!existing) {
          throw new NotFoundException('Không tìm thấy đầu sách.');
        }

        await this.assertCanModifyBook(user, tx, bookId);

        if (dto.isbn && dto.isbn !== existing.isbn) {
          const dup = await tx.books.findFirst({
            where: {
              organization_id: user.organizationId,
              isbn: dto.isbn,
              deleted_at: null,
              id: { not: bookId },
            },
          });
          if (dup) {
            throw new ConflictException(`Mã ISBN ${dto.isbn} đã được sử dụng cho đầu sách khác.`);
          }
        }

        return tx.books.update({
          where: { id: bookId },
          data: {
            ...(dto.title !== undefined ? { title: dto.title } : {}),
            ...(dto.authors !== undefined ? { authors: dto.authors } : {}),
            ...(dto.isbn !== undefined ? { isbn: dto.isbn } : {}),
            ...(dto.language !== undefined ? { language: dto.language } : {}),
            ...(dto.description !== undefined ? { description: dto.description } : {}),
            ...(dto.categories !== undefined ? { categories: dto.categories } : {}),
          },
        });
      },
    );
    if (
      dto.title !== undefined ||
      dto.authors !== undefined ||
      dto.description !== undefined ||
      dto.language !== undefined ||
      dto.categories !== undefined
    ) {
      await this.refreshEmbedding(user, bookId);
    }
    return updated;
  }

  /** Xóa mềm đầu sách (chặn nếu đang có bản sao được mượn). */
  async remove(user: AuthUser, bookId: string) {
    await this.getManagerScope(user);

    return this.prisma.withContext(
      { organizationId: user.organizationId, userId: user.id },
      async (tx) => {
        const existing = await tx.books.findFirst({
          where: { id: bookId, organization_id: user.organizationId, deleted_at: null },
        });
        if (!existing) {
          throw new NotFoundException('Không tìm thấy đầu sách.');
        }

        await this.assertCanModifyBook(user, tx, bookId);

        const activeLoansCount = await tx.book_copies.count({
          where: {
            book_id: bookId,
            deleted_at: null,
            status: 'on_loan',
          },
        });
        if (activeLoansCount > 0) {
          throw new BadRequestException(
            `Không thể xóa đầu sách vì đang có ${activeLoansCount} bản sao được khách mượn.`,
          );
        }

        const now = new Date();
        await tx.book_copies.updateMany({
          where: { book_id: bookId, deleted_at: null },
          data: { deleted_at: now },
        });

        await tx.books.update({
          where: { id: bookId },
          data: { deleted_at: now },
        });

        return { deleted: true, id: bookId };
      },
    );
  }

  /** Thêm bản sao vật lý mới cho một đầu sách tại chi nhánh. */
  async addCopy(user: AuthUser, bookId: string, dto: CreateBookCopyDto) {
    await this.assertStaffOrManager(user, dto.branchId);

    return this.prisma.withContext(
      { organizationId: user.organizationId, userId: user.id },
      async (tx) => {
        const book = await tx.books.findFirst({
          where: { id: bookId, organization_id: user.organizationId, deleted_at: null },
        });
        if (!book) {
          throw new NotFoundException('Không tìm thấy đầu sách.');
        }

        const dupBarcode = await tx.book_copies.findFirst({
          where: { organization_id: user.organizationId, barcode: dto.barcode, deleted_at: null },
        });
        if (dupBarcode) {
          throw new ConflictException(`Mã barcode ${dto.barcode} đã tồn tại trong hệ thống.`);
        }

        return tx.book_copies.create({
          data: {
            organization_id: user.organizationId,
            branch_id: dto.branchId,
            book_id: bookId,
            barcode: dto.barcode,
            status: dto.status,
          },
          include: {
            branches: { select: { id: true, code: true, name: true } },
          },
        });
      },
    );
  }

  /** Cập nhật tình trạng hoặc ghi chú của một bản sao (vd: đánh dấu hư hỏng/thất lạc). */
  async updateCopy(user: AuthUser, copyId: string, dto: UpdateBookCopyDto) {
    return this.prisma.withContext(
      { organizationId: user.organizationId, userId: user.id },
      async (tx) => {
        const copy = await tx.book_copies.findFirst({
          where: { id: copyId, organization_id: user.organizationId, deleted_at: null },
        });
        if (!copy) {
          throw new NotFoundException('Không tìm thấy bản sao sách.');
        }

        await this.assertStaffOrManager(user, copy.branch_id);

        if (copy.status === 'on_loan' && dto.status && dto.status !== 'on_loan') {
          throw new BadRequestException(
            'Bản sao đang trong phiếu mượn, vui lòng thực hiện trả sách trước khi đổi trạng thái.',
          );
        }

        const data: Prisma.book_copiesUpdateInput =
          dto.status !== undefined ? { status: dto.status } : {};

        return tx.book_copies.update({
          where: { id: copyId },
          data,
          include: {
            branches: { select: { id: true, code: true, name: true } },
          },
        });
      },
    );
  }

  /** Xóa mềm một bản sao vật lý tại chi nhánh. */
  async removeCopy(user: AuthUser, copyId: string) {
    return this.prisma.withContext(
      { organizationId: user.organizationId, userId: user.id },
      async (tx) => {
        const copy = await tx.book_copies.findFirst({
          where: { id: copyId, organization_id: user.organizationId, deleted_at: null },
        });
        if (!copy) {
          throw new NotFoundException('Không tìm thấy bản sao sách.');
        }

        await this.assertStaffOrManager(user, copy.branch_id);

        if (copy.status === 'on_loan') {
          throw new BadRequestException('Không thể xóa bản sao đang được mượn.');
        }

        await tx.book_copies.update({
          where: { id: copyId },
          data: { deleted_at: new Date() },
        });

        return { deleted: true, id: copyId };
      },
    );
  }
}