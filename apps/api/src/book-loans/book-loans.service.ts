import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUsersService } from '../auth/auth-users.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_LOAN_DAYS,
  MAX_ACTIVE_LOANS,
  MAX_TOTAL_LOAN_DAYS,
  RENEW_DAYS,
  type CreateBookLoanDto,
  type ListBookLoansQueryDto,
  type ReturnBookLoanDto,
} from './book-loans.schemas';
import { DAY_MS, calculateLateFee, defaultInPlaceDueAt, overdueDays } from './book-loans.utils';

const customerLoanInclude = {
  seat_sessions: { select: { id: true, status: true, seating_type: true, started_at: true, ended_at: true } },
  branches: { select: { id: true, code: true, name: true, late_fee_per_day: true, default_deposit_amount: true } },
  book_copies: {
    select: {
      id: true,
      barcode: true,
      status: true,
      books: { select: { id: true, title: true, authors: true } },
    },
  },
  users_book_loans_customer_id_organization_idTousers: {
    select: { id: true, full_name: true, email: true, member_code: true },
  },
} satisfies Prisma.book_loansInclude;

/** Staff mới được join `issued_by`/`received_by` vì RLS bảng `users` chỉ cho customer đọc dòng của chính mình. */
const loanInclude = {
  ...customerLoanInclude,
  users_book_loans_issued_by_organization_idTousers: {
    select: { id: true, full_name: true, email: true },
  },
  users_book_loans_received_by_organization_idTousers: {
    select: { id: true, full_name: true, email: true },
  },
} satisfies Prisma.book_loansInclude;

type StaffLoanRow = Prisma.book_loansGetPayload<{ include: typeof loanInclude }>;
type CustomerLoanRow = Prisma.book_loansGetPayload<{ include: typeof customerLoanInclude }>;
type LoanRow = StaffLoanRow | CustomerLoanRow;

interface StaffScope {
  isStaff: boolean;
  /** true = toàn chuỗi (owner hoặc vai trò không gắn chi nhánh). */
  chainWide: boolean;
  branchIds: string[];
}

@Injectable()
export class BookLoansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authUsers: AuthUsersService,
  ) {}

  private ctx(user: AuthUser) {
    return { organizationId: user.organizationId, userId: user.id };
  }

  private async getScope(user: AuthUser): Promise<StaffScope> {
    const roles = await this.authUsers.findRoles(user);
    const staffRoles = roles.filter((r) => ['owner', 'branch_manager', 'staff'].includes(r.role));
    return {
      isStaff: staffRoles.length > 0,
      chainWide: staffRoles.some((r) => r.role === 'owner' || r.branch === null),
      branchIds: staffRoles.flatMap((r) => (r.branch ? [r.branch.id] : [])),
    };
  }

  private assertStaff(scope: StaffScope) {
    if (!scope.isStaff) {
      throw new ForbiddenException('Chỉ chủ cửa hàng hoặc nhân viên mới có quyền thao tác này.');
    }
  }

  private assertBranchAccess(scope: StaffScope, branchId: string) {
    if (!scope.chainWide && !scope.branchIds.includes(branchId)) {
      throw new ForbiddenException('Bạn không có quyền thao tác phiếu mượn tại chi nhánh này.');
    }
  }

  /** Số ngày quá hạn (làm tròn lên) tính đến `at`; 0 nếu chưa quá hạn. */
  private overdueDays(dueAt: Date, at: Date): number {
    return overdueDays(dueAt, at);
  }

  private serialize(loan: LoanRow, now = new Date()) {
    const {
      branches,
      book_copies,
      seat_sessions: seatSession,
      users_book_loans_customer_id_organization_idTousers: customer,
      ...rest
    } = loan;
    const issuer =
      'users_book_loans_issued_by_organization_idTousers' in loan
        ? loan.users_book_loans_issued_by_organization_idTousers
        : null;
    const receiver =
      'users_book_loans_received_by_organization_idTousers' in loan
        ? loan.users_book_loans_received_by_organization_idTousers
        : null;
    const deposit = Number(rest.deposit_amount);
    const fee = Number(rest.late_fee_amount);
    const closed = rest.status === 'returned' || rest.status === 'lost';
    const lateFeePerDay = Number(branches.late_fee_per_day);
    const effectiveEnd = loan.returned_at ?? now;
    const overdueDays = loan.status === 'active' || loan.status === 'returned' ? this.overdueDays(loan.due_at, effectiveEnd) : 0;
    const isOverdue = loan.status === 'active' && loan.due_at.getTime() < now.getTime();
    const totalDays = Math.round((loan.due_at.getTime() - loan.loaned_at.getTime()) / DAY_MS);
    return {
      id: rest.id,
      status: rest.status,
      displayStatus: isOverdue ? 'overdue' : rest.status,
      isOverdue,
      loanType: rest.loan_type,
      /** Phiên ngồi gắn với phiếu (chỉ có khi in_place). Schema chưa có số ghế nên trả loại chỗ ngồi + giờ vào. */
      seatSession: seatSession
        ? {
            id: seatSession.id,
            status: seatSession.status,
            seatingType: seatSession.seating_type,
            startedAt: seatSession.started_at,
            endedAt: seatSession.ended_at,
          }
        : null,
      loanedAt: rest.loaned_at,
      dueAt: rest.due_at,
      returnedAt: rest.returned_at,
      lateFeeAmount: Number(rest.late_fee_amount),
      depositAmount: Number(rest.deposit_amount),
      depositStatus: rest.deposit_status,
      depositMethod: rest.deposit_method,
      /** Tiền cọc hoàn lại cho khách = cọc - phí phạt khấu trừ (chỉ khi phiếu đã đóng và có cọc). */
      refundAmount: closed && deposit > 0 ? deposit - fee : 0,
      issuedBy: issuer,
      receivedBy: receiver,
      createdAt: rest.created_at,
      updatedAt: rest.updated_at,
      overdueDays,
      lateFeePerDay,
      estimatedLateFee: loan.status === 'active' ? overdueDays * lateFeePerDay : Number(rest.late_fee_amount),
      canRenew: loan.status === 'active' && rest.loan_type === 'take_home' && !isOverdue && totalDays + RENEW_DAYS <= MAX_TOTAL_LOAN_DAYS,
      branch: { id: branches.id, code: branches.code, name: branches.name },
      copy: { id: book_copies.id, barcode: book_copies.barcode, status: book_copies.status },
      book: book_copies.books,
      customer: {
        id: customer.id,
        full_name: customer.full_name,
        email: customer.email,
        member_code: customer.member_code,
      },
    };
  }

  /** Điều kiện phân quyền: staff theo chi nhánh, customer chỉ phiếu của mình. */
  private scopeWhere(user: AuthUser, scope: StaffScope): Prisma.book_loansWhereInput {
    return {
      organization_id: user.organizationId,
      ...(scope.isStaff
        ? scope.chainWide
          ? {}
          : { branch_id: { in: scope.branchIds } }
        : { customer_id: user.id }),
    };
  }

  /** Thống kê tổng quan theo quyền; `branchId` để lọc thêm theo chi nhánh. */
  async stats(user: AuthUser, branchId?: string) {
    const scope = await this.getScope(user);
    const now = new Date();
    return this.prisma.withContext(this.ctx(user), async (tx) => {
      const base: Prisma.book_loansWhereInput = {
        ...this.scopeWhere(user, scope),
        ...(branchId ? { branch_id: branchId } : {}),
      };
      const [active, overdue, completed, fees] = await Promise.all([
        tx.book_loans.count({ where: { ...base, status: 'active', due_at: { gte: now } } }),
        tx.book_loans.count({ where: { ...base, status: 'active', due_at: { lt: now } } }),
        tx.book_loans.count({ where: { ...base, status: { in: ['returned', 'lost'] } } }),
        tx.book_loans.aggregate({ where: base, _sum: { late_fee_amount: true } }),
      ]);
      return {
        active,
        overdue,
        completed,
        totalLateFee: Number(fees._sum.late_fee_amount ?? 0),
      };
    });
  }

  async findOne(user: AuthUser, id: string) {
    const scope = await this.getScope(user);
    const include = scope.isStaff ? loanInclude : customerLoanInclude;
    return this.prisma.withContext(this.ctx(user), async (tx) => {
      const loan = await tx.book_loans.findFirst({
        where: { id, ...this.scopeWhere(user, scope) },
        include,
      });
      if (!loan) throw new NotFoundException('Không tìm thấy phiếu mượn.');
      return this.serialize(loan);
    });
  }

  async findAll(user: AuthUser, query: ListBookLoansQueryDto) {
    const scope = await this.getScope(user);
    const include = scope.isStaff ? loanInclude : customerLoanInclude;
    const { branchId, status, search, page, limit } = query;
    const now = new Date();

    return this.prisma.withContext(this.ctx(user), async (tx) => {
      const where: Prisma.book_loansWhereInput = {
        ...this.scopeWhere(user, scope),
        ...(branchId ? { branch_id: branchId } : {}),
        ...(status === 'overdue'
          ? { status: 'active', due_at: { lt: now } }
          : status === 'completed'
            ? { status: { in: ['returned', 'lost'] } }
          : status === 'active'
            ? { status: 'active', due_at: { gte: now } }
            : status
              ? { status }
              : {}),
        ...(search
          ? {
              OR: [
                ...(scope.isStaff
                  ? [
                      { users_book_loans_customer_id_organization_idTousers: { full_name: { contains: search, mode: 'insensitive' as const } } },
                      { users_book_loans_customer_id_organization_idTousers: { email: { contains: search, mode: 'insensitive' as const } } },
                    ]
                  : []),
                { book_copies: { barcode: { contains: search, mode: 'insensitive' } } },
                { book_copies: { books: { title: { contains: search, mode: 'insensitive' } } } },
              ],
            }
          : {}),
      };

      const [total, rows] = await Promise.all([
        tx.book_loans.count({ where }),
        tx.book_loans.findMany({
          where,
          include,
          orderBy: { loaned_at: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);

      return {
        data: rows.map((r) => this.serialize(r, now)),
        meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      };
    });
  }

  /** Tìm nhanh độc giả theo email / tên / mã thành viên (chỉ nhân viên). */
  async searchMembers(user: AuthUser, search: string) {
    this.assertStaff(await this.getScope(user));
    return this.prisma.withContext(this.ctx(user), (tx) =>
      tx.users.findMany({
        where: {
          organization_id: user.organizationId,
          deleted_at: null,
          is_guest: false,
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { full_name: { contains: search, mode: 'insensitive' } },
            { member_code: { contains: search, mode: 'insensitive' } },
          ],
        },
        select: { id: true, full_name: true, email: true, member_code: true },
        orderBy: { full_name: 'asc' },
        take: 20,
      }),
    );
  }

  /** Bản sao đang sẵn sàng (available) để chọn khi lập phiếu (chỉ nhân viên). */
  async findAvailableCopies(user: AuthUser, search?: string, branchId?: string, limit = 20) {
    const scope = await this.getScope(user);
    this.assertStaff(scope);
    return this.prisma.withContext(this.ctx(user), (tx) =>
      tx.book_copies.findMany({
        where: {
          organization_id: user.organizationId,
          deleted_at: null,
          status: 'available',
          ...(scope.chainWide ? {} : { branch_id: { in: scope.branchIds } }),
          ...(branchId ? { branch_id: branchId } : {}),
          ...(search
            ? {
                OR: [
                  { barcode: { contains: search, mode: 'insensitive' } },
                  { books: { title: { contains: search, mode: 'insensitive' } } },
                  { books: { authors: { contains: search, mode: 'insensitive' } } },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          barcode: true,
          branches: { select: { id: true, code: true, name: true } },
          books: { select: { title: true, authors: true } },
        },
        orderBy: { barcode: 'asc' },
        take: limit,
      }),
    );
  }

  /** Phiên ngồi đang mở (status = active) của độc giả, mới nhất trước; giới hạn theo chi nhánh nhân viên được phép. */
  async findActiveSessions(user: AuthUser, userId: string, branchId?: string) {
    const scope = await this.getScope(user);
    this.assertStaff(scope);
    if (branchId) this.assertBranchAccess(scope, branchId);
    return this.prisma.withContext(this.ctx(user), async (tx) => {
      const rows = await tx.seat_sessions.findMany({
        where: {
          organization_id: user.organizationId,
          customer_id: userId,
          status: 'active',
          ended_at: null,
          ...(branchId ? { branch_id: branchId } : scope.chainWide ? {} : { branch_id: { in: scope.branchIds } }),
        },
        select: {
          id: true,
          seating_type: true,
          started_at: true,
          branches: { select: { id: true, code: true, name: true } },
        },
        orderBy: { started_at: 'desc' },
      });
      return rows.map((s) => ({
        id: s.id,
        seatingType: s.seating_type,
        startedAt: s.started_at,
        branch: s.branches,
      }));
    });
  }

  async create(user: AuthUser, dto: CreateBookLoanDto) {
    const scope = await this.getScope(user);
    this.assertStaff(scope);

    const now = new Date();
    const inPlace = dto.loanType === 'in_place';
    const dueAt = dto.dueAt ?? (inPlace ? defaultInPlaceDueAt(now) : new Date(now.getTime() + DEFAULT_LOAN_DAYS * DAY_MS));
    if (dueAt.getTime() <= now.getTime()) {
      throw new BadRequestException('Hạn trả phải sau thời điểm hiện tại.');
    }
    if (inPlace) {
      if (dueAt.getTime() > defaultInPlaceDueAt(now).getTime()) {
        throw new BadRequestException('Mượn đọc tại chỗ chỉ được hẹn trả trong ngày hôm nay.');
      }
      if ((dto.depositAmount ?? 0) > 0) {
        throw new BadRequestException('Mượn đọc tại chỗ không thu tiền cọc.');
      }
    } else if (dueAt.getTime() - now.getTime() > MAX_TOTAL_LOAN_DAYS * DAY_MS) {
      throw new BadRequestException(`Thời hạn mượn tối đa là ${MAX_TOTAL_LOAN_DAYS} ngày.`);
    }

    return this.prisma.withContext(this.ctx(user), async (tx) => {
      // 1. Bản sao
      const copy = await tx.book_copies.findFirst({
        where: {
          organization_id: user.organizationId,
          deleted_at: null,
          ...(dto.bookCopyId ? { id: dto.bookCopyId } : { barcode: dto.barcode }),
        },
      });
      if (!copy) throw new NotFoundException('Không tìm thấy bản sao sách (hoặc bản sao đã bị xóa).');
      this.assertBranchAccess(scope, copy.branch_id);
      if (copy.status !== 'available') {
        const reason: Record<string, string> = {
          on_loan: 'đang được mượn',
          damaged: 'đang hư hỏng / bảo trì',
          lost: 'đã thất lạc',
        };
        throw new BadRequestException(`Bản sao ${copy.barcode} ${reason[copy.status] ?? 'chưa sẵn sàng'}, không thể cho mượn.`);
      }

      // 2. Độc giả cùng tổ chức
      const member = await tx.users.findFirst({
        where: {
          organization_id: user.organizationId,
          deleted_at: null,
          is_guest: false,
          ...(dto.userId ? { id: dto.userId } : { email: { equals: dto.email, mode: 'insensitive' } }),
        },
        select: { id: true, full_name: true },
      });
      if (!member) throw new NotFoundException('Không tìm thấy độc giả thuộc tổ chức này.');

      const activeCount = await tx.book_loans.count({
        where: { organization_id: user.organizationId, customer_id: member.id, status: 'active' },
      });
      if (activeCount >= MAX_ACTIVE_LOANS) {
        throw new BadRequestException(`Độc giả đang mượn ${activeCount} cuốn chưa trả, vượt giới hạn ${MAX_ACTIVE_LOANS} cuốn.`);
      }

      // Đọc tại chỗ: chk_book_loans_session bắt buộc seat_session_id; fk gắn (session, branch) nên
      // phiên phải thuộc đúng chi nhánh của bản sao. chk_book_loans_in_place_no_deposit: không cọc.
      let seatSessionId: string | null = null;
      if (inPlace) {
        const session = await tx.seat_sessions.findFirst({
          where: {
            organization_id: user.organizationId,
            customer_id: member.id,
            branch_id: copy.branch_id,
            status: 'active',
            ended_at: null,
            ...(dto.seatSessionId ? { id: dto.seatSessionId } : {}),
          },
          select: { id: true },
          orderBy: { started_at: 'desc' },
        });
        if (!session) {
          throw new BadRequestException('Khách hàng chưa có phiên ngồi đang hoạt động tại chi nhánh này để mượn đọc tại chỗ');
        }
        seatSessionId = session.id;
      }

      // Tiền cọc: chk_book_loans_deposit yêu cầu cọc > 0 phải có phương thức và trạng thái cọc.
      let deposit = 0n;
      if (!inPlace) {
        const branch = await tx.branches.findFirst({
          where: { id: copy.branch_id, organization_id: user.organizationId },
          select: { default_deposit_amount: true },
        });
        deposit = BigInt(dto.depositAmount ?? Number(branch?.default_deposit_amount ?? 0));
      }

      // 3. Giữ chỗ bản sao một cách nguyên tử (tránh 2 phiếu cùng lúc)
      const claimed = await tx.book_copies.updateMany({
        where: { id: copy.id, status: 'available', deleted_at: null },
        data: { status: 'on_loan', updated_at: now },
      });
      if (claimed.count === 0) {
        throw new BadRequestException(`Bản sao ${copy.barcode} vừa được mượn bởi người khác.`);
      }

      const loan = await tx.book_loans.create({
        data: {
          organization_id: user.organizationId,
          branch_id: copy.branch_id,
          book_copy_id: copy.id,
          customer_id: member.id,
          loan_type: inPlace ? 'in_place' : 'take_home',
          seat_session_id: seatSessionId,
          deposit_amount: deposit,
          deposit_method: deposit > 0n ? 'cash' : null,
          deposit_status: deposit > 0n ? 'held' : null,
          status: 'active',
          loaned_at: now,
          due_at: dueAt,
          issued_by: user.id,
        },
        include: loanInclude,
      });
      return this.serialize(loan, now);
    });
  }

  async returnLoan(user: AuthUser, id: string, dto: ReturnBookLoanDto) {
    const scope = await this.getScope(user);
    this.assertStaff(scope);
    const now = new Date();

    return this.prisma.withContext(this.ctx(user), async (tx) => {
      const loan = await tx.book_loans.findFirst({
        where: { id, organization_id: user.organizationId },
        include: loanInclude,
      });
      if (!loan) throw new NotFoundException('Không tìm thấy phiếu mượn.');
      this.assertBranchAccess(scope, loan.branch_id);
      if (loan.status !== 'active') {
        throw new BadRequestException('Phiếu mượn này đã được xử lý, không thể trả lại.');
      }

      const deposit = Number(loan.deposit_amount);
      const perDay = Number(loan.branches.late_fee_per_day);
      const autoFee = calculateLateFee(loan.due_at, now, perDay, deposit);
      const fee = dto.lateFeeAmount ?? (dto.result === 'lost' ? deposit : autoFee);
      // chk_book_loans_fee: 0 <= late_fee_amount <= deposit_amount (phí được trừ vào tiền cọc).
      if (fee > deposit) {
        throw new BadRequestException(
          deposit === 0
            ? `Phiếu mượn này không có tiền cọc nên không thể ghi nhận tiền phạt ${fee.toLocaleString('vi-VN')}₫. Vui lòng nhập tiền phạt bằng 0.`
            : `Tiền phạt (${fee.toLocaleString('vi-VN')}₫) không được vượt quá tiền cọc của phiếu (${deposit.toLocaleString('vi-VN')}₫).`,
        );
      }
      const lost = dto.result === 'lost';
      const copyStatus = lost ? 'lost' : dto.condition === 'damaged' ? 'damaged' : 'available';

      const closed = await tx.book_loans.updateMany({
        where: { id, status: 'active' },
        data: {
          status: lost ? 'lost' : 'returned',
          returned_at: now,
          received_by: user.id,
          late_fee_amount: BigInt(fee),
          ...(deposit > 0 ? { deposit_status: fee >= deposit ? 'forfeited' : 'refunded' } : {}),
          updated_at: now,
        },
      });
      if (closed.count === 0) throw new BadRequestException('Phiếu mượn vừa được xử lý bởi người khác.');

      await tx.book_copies.update({
        where: { id: loan.book_copy_id },
        data: { status: copyStatus, updated_at: now },
      });

      const updated = await tx.book_loans.findUniqueOrThrow({ where: { id }, include: loanInclude });
      return this.serialize(updated, now);
    });
  }

  async renew(user: AuthUser, id: string) {
    const scope = await this.getScope(user);
    const include = scope.isStaff ? loanInclude : customerLoanInclude;
    const now = new Date();

    return this.prisma.withContext(this.ctx(user), async (tx) => {
      const loan = await tx.book_loans.findFirst({
        where: { id, organization_id: user.organizationId },
        include,
      });
      if (!loan) throw new NotFoundException('Không tìm thấy phiếu mượn.');

      if (scope.isStaff) {
        this.assertBranchAccess(scope, loan.branch_id);
      } else if (loan.customer_id !== user.id) {
        // Không tiết lộ phiếu của người khác.
        throw new NotFoundException('Không tìm thấy phiếu mượn.');
      }

      if (loan.loan_type === 'in_place') throw new BadRequestException('Không thể gia hạn phiếu mượn đọc tại chỗ');
      if (loan.status !== 'active') throw new BadRequestException('Chỉ phiếu đang mượn mới được gia hạn.');
      if (loan.due_at.getTime() < now.getTime()) {
        throw new BadRequestException('Phiếu đã quá hạn, không thể gia hạn. Vui lòng trả sách.');
      }
      const newDue = new Date(loan.due_at.getTime() + RENEW_DAYS * DAY_MS);
      if (newDue.getTime() - loan.loaned_at.getTime() > MAX_TOTAL_LOAN_DAYS * DAY_MS) {
        throw new BadRequestException(`Đã đạt số lần gia hạn tối đa (tổng thời hạn mượn không quá ${MAX_TOTAL_LOAN_DAYS} ngày).`);
      }

      const updated = await tx.book_loans.update({
        where: { id },
        data: { due_at: newDue, updated_at: now },
        include,
      });
      return this.serialize(updated, now);
    });
  }
}
