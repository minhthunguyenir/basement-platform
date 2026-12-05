import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { RlsContextService } from '../auth/rls-context.service';
import { isUniqueViolation } from '../common/prisma-errors';
import { OccupancyService } from '../occupancy/occupancy.service';
import type { CreateBranchDto, UpdateBranchDto } from './branches.schemas';

type Tx = Prisma.TransactionClient;

const branchSelect = {
  id: true,
  code: true,
  name: true,
  address: true,
  timezone: true,
  capacity: true,
  opening_hours: true,
  late_fee_per_day: true,
  default_deposit_amount: true,
  deleted_at: true,
} satisfies Prisma.branchesSelect;

type BranchRow = Prisma.branchesGetPayload<{ select: typeof branchSelect }>;

export interface OpeningHours {
  open: string;
  close: string;
}

/** Chi nhánh trả cho client. Tiền (bigint trong DB) đổi sang number vì JSON không có bigint. */
export interface BranchView {
  id: string;
  code: string;
  name: string;
  address: string | null;
  timezone: string;
  capacity: number;
  openingHours: OpeningHours | null;
  lateFeePerDay: number;
  defaultDepositAmount: number;
  /** Thời điểm khóa (xóa mềm); null = đang hoạt động. */
  lockedAt: Date | null;
}

function toOpeningHours(value: Prisma.JsonValue): OpeningHours | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const { open, close } = value as Record<string, unknown>;
    if (typeof open === 'string' && typeof close === 'string') {
      return { open, close };
    }
  }
  return null;
}

export function toBranchView(row: BranchRow): BranchView {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    address: row.address,
    timezone: row.timezone,
    capacity: row.capacity,
    openingHours: toOpeningHours(row.opening_hours),
    lateFeePerDay: Number(row.late_fee_per_day),
    defaultDepositAmount: Number(row.default_deposit_amount),
    lockedAt: row.deleted_at,
  };
}

/** Giá trị cho cột jsonb: null phải ghi bằng Prisma.DbNull. */
function openingHoursData(value: OpeningHours | null | undefined) {
  return value === undefined ? undefined : value === null ? Prisma.DbNull : { ...value };
}

const CODE_TAKEN = 'Mã chi nhánh đã được dùng cho một chi nhánh đang hoạt động.';

/**
 * A. Quản lý chi nhánh.
 *
 * Phân quyền (guard @RequireRole ở controller chặn trước, RLS kiểm tra lại):
 * - xem: công khai (policy branches_select);
 * - thêm, khóa, mở lại: chủ chuỗi. RLS cho quản lý chi nhánh UPDATE chi nhánh của mình, tức là về mặt DB
 *   quản lý cũng đặt được deleted_at; API chỉ cho chủ chuỗi khóa;
 * - sửa: chủ chuỗi hoặc quản lý của chính chi nhánh đó (branches_update_manager).
 *
 * Khóa = xóa mềm (deleted_at). Chi nhánh bị khóa không hiện trong danh sách công khai và số chỗ
 * (app.branch_occupancy() bỏ qua), không check-in được (seat-sessions kiểm tra deleted_at).
 * Thay đổi ảnh hưởng số chỗ (thêm, khóa, mở, đổi sức chứa hoặc tên) được phát lại qua /occupancy.
 */
@Injectable()
export class BranchesService {
  constructor(
    private readonly rls: RlsContextService,
    private readonly occupancy: OccupancyService,
  ) {}

  /** Chi nhánh đang hoạt động, theo mã. */
  async listActive(): Promise<BranchView[]> {
    const rows = await this.rls.run((tx) =>
      tx.branches.findMany({ where: { deleted_at: null }, orderBy: { code: 'asc' }, select: branchSelect }),
    );
    return rows.map(toBranchView);
  }

  /** Chi nhánh đã khóa (chỉ chủ chuỗi gọi, guard đã kiểm tra), mới khóa trước. */
  async listLocked(): Promise<BranchView[]> {
    const rows = await this.rls.run((tx) =>
      tx.branches.findMany({
        where: { deleted_at: { not: null } },
        orderBy: { deleted_at: 'desc' },
        select: branchSelect,
      }),
    );
    return rows.map(toBranchView);
  }

  async get(branchId: string): Promise<BranchView> {
    const row = await this.rls.run((tx) =>
      tx.branches.findFirst({ where: { id: branchId, deleted_at: null }, select: branchSelect }),
    );
    if (!row) {
      throw new NotFoundException('Không tìm thấy chi nhánh.');
    }
    return toBranchView(row);
  }

  async create(user: AuthUser, dto: CreateBranchDto): Promise<BranchView> {
    let row: BranchRow;
    try {
      row = await this.rls.run((tx) =>
        tx.branches.create({
          data: {
            organization_id: user.organizationId,
            code: dto.code,
            name: dto.name,
            address: dto.address ?? null,
            capacity: dto.capacity,
            opening_hours: openingHoursData(dto.openingHours),
            late_fee_per_day: BigInt(dto.lateFeePerDay ?? 0),
            default_deposit_amount: BigInt(dto.defaultDepositAmount ?? 0),
          },
          select: branchSelect,
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(CODE_TAKEN);
      }
      throw error;
    }
    await this.occupancy.publishChange(user.organizationId);
    return toBranchView(row);
  }

  /** Sửa chi nhánh đang hoạt động. Không cho sức chứa nhỏ hơn số khách đang ngồi (409). */
  async update(user: AuthUser, branchId: string, dto: UpdateBranchDto): Promise<BranchView> {
    const row = await this.rls.run(async (tx) => {
      await this.findActiveForUpdate(tx, branchId);
      if (dto.capacity !== undefined) {
        const active = await this.activeSessionCount(tx, branchId);
        if (dto.capacity < active) {
          throw new ConflictException(`Đang có ${active} khách ngồi, sức chứa không được nhỏ hơn số này.`);
        }
      }
      const { count } = await tx.branches.updateMany({
        where: { id: branchId, deleted_at: null },
        data: {
          name: dto.name,
          address: dto.address,
          capacity: dto.capacity,
          opening_hours: openingHoursData(dto.openingHours),
          late_fee_per_day: dto.lateFeePerDay === undefined ? undefined : BigInt(dto.lateFeePerDay),
          default_deposit_amount:
            dto.defaultDepositAmount === undefined ? undefined : BigInt(dto.defaultDepositAmount),
        },
      });
      // RLS (branches_update_manager) không cho sửa: UPDATE không đụng dòng nào.
      if (count === 0) {
        throw new NotFoundException('Không tìm thấy chi nhánh.');
      }
      return tx.branches.findFirstOrThrow({ where: { id: branchId }, select: branchSelect });
    });
    if (dto.capacity !== undefined || dto.name !== undefined) {
      await this.occupancy.publishChange(user.organizationId);
    }
    return toBranchView(row);
  }

  /** Khóa chi nhánh (xóa mềm). Còn khách đang ngồi thì 409: đóng hết phiên trước. */
  async lock(user: AuthUser, branchId: string): Promise<BranchView> {
    const row = await this.rls.run(async (tx) => {
      await this.findActiveForUpdate(tx, branchId);
      const active = await this.activeSessionCount(tx, branchId);
      if (active > 0) {
        throw new ConflictException(`Chi nhánh đang có ${active} khách ngồi. Đóng hết phiên rồi mới khóa.`);
      }
      const { count } = await tx.branches.updateMany({
        where: { id: branchId, deleted_at: null },
        data: { deleted_at: await this.dbNow(tx) },
      });
      if (count === 0) {
        throw new NotFoundException('Không tìm thấy chi nhánh.');
      }
      return tx.branches.findFirstOrThrow({ where: { id: branchId }, select: branchSelect });
    });
    await this.occupancy.publishChange(user.organizationId);
    return toBranchView(row);
  }

  /** Mở lại chi nhánh đã khóa. Mã đã được chi nhánh khác dùng thì 409. */
  async unlock(user: AuthUser, branchId: string): Promise<BranchView> {
    let row: BranchRow;
    try {
      row = await this.rls.run(async (tx) => {
        const { count } = await tx.branches.updateMany({
          where: { id: branchId, deleted_at: { not: null } },
          data: { deleted_at: null },
        });
        if (count === 0) {
          throw new NotFoundException('Không tìm thấy chi nhánh đã khóa.');
        }
        return tx.branches.findFirstOrThrow({ where: { id: branchId }, select: branchSelect });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(CODE_TAKEN);
      }
      throw error;
    }
    await this.occupancy.publishChange(user.organizationId);
    return toBranchView(row);
  }

  /**
   * Chi nhánh đang hoạt động (404 nếu không), kèm khóa theo chi nhánh đến hết giao dịch: cùng khóa với
   * check-in, nên không có khách nào vào giữa lúc đếm phiên và lúc giảm sức chứa/khóa chi nhánh.
   */
  private async findActiveForUpdate(tx: Tx, branchId: string): Promise<void> {
    const branch = await tx.branches.findFirst({ where: { id: branchId, deleted_at: null }, select: { id: true } });
    if (!branch) {
      throw new NotFoundException('Không tìm thấy chi nhánh.');
    }
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${branchId}, 0))`;
  }

  /** Số phiên đang mở, qua app.branch_occupancy() (không cần quyền đọc từng phiên). */
  private async activeSessionCount(tx: Tx, branchId: string): Promise<number> {
    const [row] = await tx.$queryRaw<{ active_sessions: number }[]>`
      SELECT active_sessions FROM app.branch_occupancy() WHERE branch_id = ${branchId}::uuid`;
    return row?.active_sessions ?? 0;
  }

  private async dbNow(tx: Tx): Promise<Date> {
    const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
    return now;
  }
}
