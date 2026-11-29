import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { BookLoansService } from './book-loans.service';
import { availableCopiesQuerySchema, createBookLoanSchema, type CreateBookLoanDto } from './book-loans.schemas';

const ORG = '00000000-0000-4000-a000-000000000001';
const HCM = { id: '11111111-1111-4111-a111-111111111111', code: 'HCM', name: 'Hồ Chí Minh' };
const DN = { id: '22222222-2222-4222-a222-222222222222', code: 'DN', name: 'Đà Nẵng' };
const MEMBER = { id: '33333333-3333-4333-a333-333333333333', full_name: 'Độc giả A' };
const SESSION_ID = '44444444-4444-4444-a444-444444444444';
const COPY_ID = '55555555-5555-4555-a555-555555555555';

type Role = { role: 'owner' | 'branch_manager' | 'staff' | 'customer'; branch: typeof HCM | null };

const actor = (id: string): AuthUser => ({ id, organizationId: ORG, fullName: null, email: null, phone: null, memberCode: 'X' });
const OWNER = actor('66666666-6666-4666-a666-666666666666');
const STAFF_HCM = actor('77777777-7777-4777-a777-777777777777');

const ROLES: Record<string, Role[]> = {
  [OWNER.id]: [{ role: 'owner', branch: null }],
  [STAFF_HCM.id]: [{ role: 'staff', branch: HCM }],
};

function loanRow(overrides: Record<string, unknown> = {}) {
  const branch = (overrides.branchRef as typeof HCM | undefined) ?? HCM;
  return {
    id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
    organization_id: ORG,
    branch_id: branch.id,
    book_copy_id: COPY_ID,
    customer_id: MEMBER.id,
    loan_type: 'take_home',
    seat_session_id: null,
    status: 'active',
    loaned_at: new Date(),
    due_at: new Date(Date.now() + 7 * 86_400_000),
    returned_at: null,
    deposit_amount: 50_000n,
    deposit_method: 'cash',
    deposit_status: 'held',
    late_fee_amount: 0n,
    created_at: new Date(),
    updated_at: new Date(),
    branches: { ...branch, late_fee_per_day: 5_000n, default_deposit_amount: 50_000n },
    book_copies: { id: COPY_ID, barcode: `${branch.code}-BK0001-01`, status: 'on_loan', books: { id: 'b', title: 'Sách', authors: 'Tác giả' } },
    seat_sessions: null,
    users_book_loans_customer_id_organization_idTousers: { id: MEMBER.id, full_name: 'A', email: 'a@x.vn', member_code: 'M1' },
    users_book_loans_issued_by_organization_idTousers: { id: STAFF_HCM.id, full_name: 'S', email: 's@x.vn' },
    users_book_loans_received_by_organization_idTousers: null,
    ...overrides,
  };
}

interface Fixture {
  copyBranch?: typeof HCM;
  copyStatus?: string;
  activeLoans?: number;
  session?: { id: string } | null;
  loan?: ReturnType<typeof loanRow>;
}

function setup(f: Fixture = {}) {
  const copyBranch = f.copyBranch ?? HCM;
  const tx = {
    book_copies: {
      findFirst: jest.fn().mockResolvedValue({ id: COPY_ID, barcode: `${copyBranch.code}-BK0001-01`, branch_id: copyBranch.id, status: f.copyStatus ?? 'available' }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn().mockResolvedValue({}),
    },
    users: { findFirst: jest.fn().mockResolvedValue(MEMBER) },
    branches: { findFirst: jest.fn().mockResolvedValue({ default_deposit_amount: 50_000n }) },
    seat_sessions: { findFirst: jest.fn().mockResolvedValue(f.session ?? null) },
    book_loans: {
      count: jest.fn().mockResolvedValue(f.activeLoans ?? 0),
      create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve(
          loanRow({
            ...data,
            branchRef: copyBranch,
            seat_sessions: data.seat_session_id
              ? { id: data.seat_session_id, status: 'active', seating_type: 'laptop', started_at: new Date(), ended_at: null }
              : null,
          }),
        ),
      ),
      findFirst: jest.fn().mockResolvedValue(f.loan ?? loanRow({ branchRef: copyBranch })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockImplementation(() => Promise.resolve(f.loan ?? loanRow({ branchRef: copyBranch, status: 'returned' }))),
    },
  };
  const prisma = { withContext: jest.fn((_ctx: unknown, cb: (t: typeof tx) => unknown) => cb(tx)) };
  const authUsers = { findRoles: jest.fn((u: AuthUser) => Promise.resolve(ROLES[u.id] ?? [])) };
  const service = new BookLoansService(prisma as never, authUsers as never);
  return { service, tx };
}

const dto = (extra: Partial<CreateBookLoanDto> = {}): CreateBookLoanDto =>
  createBookLoanSchema.parse({ userId: MEMBER.id, bookCopyId: COPY_ID, ...extra });

describe('BookLoansService.create', () => {
  describe('mượn mang về (take_home)', () => {
    it('mặc định loanType = take_home, thành công và chuyển bản sao sang on_loan', async () => {
      const { service, tx } = setup();
      expect(dto().loanType).toBe('take_home');

      const result = await service.create(STAFF_HCM, dto());

      expect(tx.book_copies.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'on_loan' }) }));
      const data = tx.book_loans.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ loan_type: 'take_home', seat_session_id: null, deposit_amount: 50_000n, deposit_method: 'cash', deposit_status: 'held' });
      expect(tx.seat_sessions.findFirst).not.toHaveBeenCalled();
      expect(result.loanType).toBe('take_home');
      expect(result.seatSession).toBeNull();
    });
  });

  describe('đọc tại chỗ (in_place)', () => {
    it('thành công khi khách có phiên ngồi đang mở tại chi nhánh của bản sao: không cọc, gắn seat_session_id', async () => {
      const { service, tx } = setup({ session: { id: SESSION_ID } });

      const result = await service.create(STAFF_HCM, dto({ loanType: 'in_place' }));

      expect(tx.seat_sessions.findFirst.mock.calls[0][0].where).toMatchObject({
        customer_id: MEMBER.id,
        branch_id: HCM.id,
        status: 'active',
        ended_at: null,
      });
      const data = tx.book_loans.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ loan_type: 'in_place', seat_session_id: SESSION_ID, deposit_amount: 0n, deposit_method: null, deposit_status: null });
      expect(tx.book_copies.updateMany).toHaveBeenCalled();
      expect(result.loanType).toBe('in_place');
      expect(result.seatSession).toMatchObject({ id: SESSION_ID, seatingType: 'laptop' });
      // hạn trả mặc định: trong ngày
      expect(result.dueAt.getTime() - Date.now()).toBeLessThanOrEqual(25 * 60 * 60 * 1000);
    });

    it('từ chối 400 khi khách không có phiên ngồi mở tại chi nhánh, và không giữ chỗ bản sao', async () => {
      const { service, tx } = setup({ session: null });

      const attempt = service.create(STAFF_HCM, dto({ loanType: 'in_place' }));

      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      await expect(attempt).rejects.toThrow('Khách hàng chưa có phiên ngồi đang hoạt động tại chi nhánh này để mượn đọc tại chỗ');
      expect(tx.book_copies.updateMany).not.toHaveBeenCalled();
      expect(tx.book_loans.create).not.toHaveBeenCalled();
    });

    it('từ chối khi có tiền cọc (chk_book_loans_in_place_no_deposit)', async () => {
      const { service } = setup({ session: { id: SESSION_ID } });
      await expect(service.create(STAFF_HCM, dto({ loanType: 'in_place', depositAmount: 10_000 }))).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it('chặn mượn khi độc giả đã có 3 cuốn chưa trả', async () => {
    const { service, tx } = setup({ activeLoans: 3 });

    await expect(service.create(STAFF_HCM, dto())).rejects.toThrow(/vượt giới hạn 3 cuốn/);
    expect(tx.book_copies.updateMany).not.toHaveBeenCalled();
    expect(tx.book_loans.create).not.toHaveBeenCalled();
  });

  it('vẫn cho mượn khi đang có 2 cuốn chưa trả', async () => {
    const { service } = setup({ activeLoans: 2 });
    await expect(service.create(STAFF_HCM, dto())).resolves.toBeDefined();
  });

  it('từ chối bản sao không còn available', async () => {
    const { service } = setup({ copyStatus: 'on_loan' });
    await expect(service.create(STAFF_HCM, dto())).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('BookLoansService.returnLoan', () => {
  it('trả đúng hạn: phí 0đ, hoàn cọc, bản sao về available', async () => {
    const { service, tx } = setup();
    await service.returnLoan(STAFF_HCM, 'loan-id', { result: 'returned', condition: 'available' });

    const data = tx.book_loans.updateMany.mock.calls[0][0].data;
    expect(data).toMatchObject({ status: 'returned', late_fee_amount: 0n, deposit_status: 'refunded' });
    expect(tx.book_copies.update.mock.calls[0][0].data.status).toBe('available');
  });

  it('trễ 3 ngày: phí = 3 × 5.000đ', async () => {
    const loan = loanRow({ due_at: new Date(Date.now() - 2.5 * 86_400_000) });
    const { service, tx } = setup({ loan });
    await service.returnLoan(STAFF_HCM, 'loan-id', { result: 'returned', condition: 'available' });
    expect(tx.book_loans.updateMany.mock.calls[0][0].data.late_fee_amount).toBe(15_000n);
  });

  it('trễ rất lâu: phí bị chặn ở mức tiền cọc (late_fee_amount <= deposit_amount) và cọc bị khấu trừ hết', async () => {
    const loan = loanRow({ due_at: new Date(Date.now() - 100 * 86_400_000) });
    const { service, tx } = setup({ loan });
    await service.returnLoan(STAFF_HCM, 'loan-id', { result: 'returned', condition: 'available' });
    const data = tx.book_loans.updateMany.mock.calls[0][0].data;
    expect(data.late_fee_amount).toBe(50_000n);
    expect(data.deposit_status).toBe('forfeited');
  });

  it('từ chối phí nhập tay vượt tiền cọc', async () => {
    const { service } = setup();
    await expect(service.returnLoan(STAFF_HCM, 'loan-id', { result: 'returned', condition: 'available', lateFeeAmount: 60_000 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('phiếu đọc tại chỗ (cọc 0) trễ hạn: phí luôn 0', async () => {
    const loan = loanRow({ loan_type: 'in_place', deposit_amount: 0n, deposit_method: null, deposit_status: null, due_at: new Date(Date.now() - 5 * 86_400_000) });
    const { service, tx } = setup({ loan });
    await service.returnLoan(STAFF_HCM, 'loan-id', { result: 'returned', condition: 'available' });
    expect(tx.book_loans.updateMany.mock.calls[0][0].data.late_fee_amount).toBe(0n);
  });
});

describe('Cách ly chéo chi nhánh', () => {
  it('staff HCM lập phiếu cho bản sao của chi nhánh Đà Nẵng → 403, không giữ chỗ bản sao', async () => {
    const { service, tx } = setup({ copyBranch: DN, session: { id: SESSION_ID } });

    await expect(service.create(STAFF_HCM, dto())).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create(STAFF_HCM, dto({ loanType: 'in_place' }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.book_copies.updateMany).not.toHaveBeenCalled();
    expect(tx.book_loans.create).not.toHaveBeenCalled();
  });

  it('staff HCM xác nhận trả phiếu của chi nhánh Đà Nẵng → 403, phiếu không bị đóng', async () => {
    const { service, tx } = setup({ loan: loanRow({ branchRef: DN }) });

    await expect(service.returnLoan(STAFF_HCM, 'loan-id', { result: 'returned', condition: 'available' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.book_loans.updateMany).not.toHaveBeenCalled();
    expect(tx.book_copies.update).not.toHaveBeenCalled();
  });

  it('staff HCM xem phiên ngồi của chi nhánh Đà Nẵng → 403', async () => {
    const { service } = setup();
    await expect(service.findActiveSessions(STAFF_HCM, MEMBER.id, DN.id)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('staff HCM vẫn thao tác được tại chi nhánh của mình', async () => {
    const { service } = setup({ copyBranch: HCM });
    await expect(service.create(STAFF_HCM, dto())).resolves.toBeDefined();
  });

  it('owner thao tác được trên mọi chi nhánh (mượn và trả)', async () => {
    const a = setup({ copyBranch: DN });
    await expect(a.service.create(OWNER, dto())).resolves.toMatchObject({ branch: { code: 'DN' } });

    const b = setup({ loan: loanRow({ branchRef: DN }) });
    await expect(b.service.returnLoan(OWNER, 'loan-id', { result: 'returned', condition: 'available' })).resolves.toBeDefined();
    expect(b.tx.book_loans.updateMany).toHaveBeenCalled();
  });

  it('người không phải nhân viên (customer) không được lập phiếu → 403', async () => {
    const customer = actor('88888888-8888-4888-a888-888888888888');
    const { service } = setup();
    await expect(service.create(customer, dto())).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('findAvailableCopies (tìm bản sao phía server)', () => {
  it('q/search tìm không phân biệt hoa thường theo mã vạch, tên sách, tác giả; chỉ available; có limit', async () => {
    const { service, tx } = setup();
    const findMany = jest.fn().mockResolvedValue([]);
    (tx.book_copies as Record<string, unknown>).findMany = findMany;

    const q = availableCopiesQuerySchema.parse({ q: ' harry ', branchId: HCM.id, limit: '30' });
    expect(q).toMatchObject({ search: 'harry', limit: 30 });
    await service.findAvailableCopies(STAFF_HCM, q.search, q.branchId, q.limit);

    const args = findMany.mock.calls[0][0];
    expect(args.where.status).toBe('available');
    expect(args.where.branch_id).toBe(HCM.id);
    expect(args.where.OR).toEqual([
      { barcode: { contains: 'harry', mode: 'insensitive' } },
      { books: { title: { contains: 'harry', mode: 'insensitive' } } },
      { books: { authors: { contains: 'harry', mode: 'insensitive' } } },
    ]);
    expect(args.take).toBe(30);
  });

  it('mặc định limit = 20, tối đa 30', () => {
    expect(availableCopiesQuerySchema.parse({}).limit).toBe(20);
    expect(availableCopiesQuerySchema.safeParse({ limit: '31' }).success).toBe(false);
  });
});

describe('BookLoansService.renew', () => {
  it('từ chối gia hạn phiếu đọc tại chỗ', async () => {
    const loan = loanRow({ loan_type: 'in_place', deposit_amount: 0n, deposit_method: null, deposit_status: null });
    const { service, tx } = setup({ loan });
    const attempt = service.renew(STAFF_HCM, 'loan-id');
    await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
    await expect(attempt).rejects.toThrow('Không thể gia hạn phiếu mượn đọc tại chỗ');
    expect((tx.book_loans as Record<string, unknown>).update).toBeUndefined();
  });

  it('phiếu mang về còn hạn được gia hạn thêm 7 ngày', async () => {
    const loan = loanRow({ due_at: new Date(Date.now() + 86_400_000) });
    const { service, tx } = setup({ loan });
    const update = jest.fn().mockImplementation(({ data }: { data: { due_at: Date } }) => Promise.resolve({ ...loan, ...data }));
    (tx.book_loans as Record<string, unknown>).update = update;
    const result = await service.renew(STAFF_HCM, 'loan-id');
    expect(update.mock.calls[0][0].data.due_at.getTime() - loan.due_at.getTime()).toBe(7 * 86_400_000);
    expect(result.canRenew).toBe(true);
  });
});
