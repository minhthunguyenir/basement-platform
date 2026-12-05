import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { PasswordService } from '../auth/password.service';
import { RlsContextService } from '../auth/rls-context.service';
import { generateMemberCode } from '../common/member-code';
import { isUniqueViolation } from '../common/prisma-errors';
import { customerSelect, toCustomerView, type CustomerView } from './account-view';
import type { CustomerLookupQuery, RegisterCustomerDto } from './accounts.schemas';

type Tx = Prisma.TransactionClient;

export interface RegisterCustomerResult {
  customer: CustomerView;
  /** true: nâng khách vãng lai cùng số điện thoại (giữ id, lịch sử và mã thành viên cũ). */
  upgraded: boolean;
}

/**
 * A. Tài khoản khách tại quầy. Không có đăng ký công khai: chỉ nhân viên tạo tài khoản khách.
 *
 * app.register_customer() là SECURITY DEFINER và KHÔNG tự kiểm tra vai trò, nên controller bắt buộc
 * @RequireRole(STAFF_ROLES). Hàm nâng khách vãng lai trùng số điện thoại thành tài khoản (giữ member_code cũ),
 * nếu không thì tạo người dùng mới; luôn bảo đảm có vai trò customer.
 */
@Injectable()
export class CustomersService {
  constructor(
    private readonly rls: RlsContextService,
    private readonly passwords: PasswordService,
  ) {}

  /** Khớp chính xác SĐT hoặc mã thành viên, chỉ người dùng chưa bị khóa. Không thấy thì null. */
  async lookup(query: CustomerLookupQuery): Promise<CustomerView | null> {
    const row = await this.rls.run((tx) =>
      tx.users.findFirst({
        where: {
          deleted_at: null,
          ...(query.phone ? { phone: query.phone } : { member_code: query.memberCode }),
        },
        select: customerSelect,
      }),
    );
    return row ? toCustomerView(row) : null;
  }

  async register(user: AuthUser, dto: RegisterCustomerDto): Promise<RegisterCustomerResult> {
    // Kiểm tra trùng TRƯỚC khi băm mật khẩu: scrypt tốn ~128 MiB, không băm cho yêu cầu chắc chắn bị từ chối.
    const guest = await this.rls.run((tx) => this.assertCanRegister(tx, dto));
    const passwordHash = await this.passwords.hash(dto.password);
    try {
      const customer = await this.rls.run(async (tx) => {
        const [{ id }] = await tx.$queryRaw<{ id: string }[]>`
          SELECT app.register_customer(${dto.fullName}::varchar, ${dto.phone}::varchar, ${dto.email ?? null}::varchar,
                                       ${passwordHash}::text, ${generateMemberCode()}::varchar) AS id`;
        return tx.users.findFirstOrThrow({ where: { id }, select: customerSelect });
      });
      return { customer: toCustomerView(customer), upgraded: guest !== null };
    } catch (error) {
      // Quầy khác vừa tạo cùng số điện thoại/email giữa hai giao dịch.
      if (isUniqueViolation(error)) {
        throw new ConflictException('Số điện thoại hoặc email đã được dùng cho một tài khoản khác.');
      }
      throw error;
    }
  }

  /** Trả khách vãng lai cùng số (sẽ được nâng cấp), hoặc null. Số/email đã thuộc tài khoản thì 409. */
  private async assertCanRegister(tx: Tx, dto: RegisterCustomerDto): Promise<{ id: string } | null> {
    const samePhone = await tx.users.findFirst({
      where: { phone: dto.phone, deleted_at: null },
      select: { id: true, is_guest: true, member_code: true },
    });
    if (samePhone && !samePhone.is_guest) {
      throw new ConflictException(`Số điện thoại này đã có tài khoản (mã thành viên ${samePhone.member_code}).`);
    }
    if (dto.email) {
      const sameEmail = await tx.users.findFirst({
        where: {
          email: { equals: dto.email, mode: 'insensitive' },
          deleted_at: null,
          ...(samePhone ? { id: { not: samePhone.id } } : {}),
        },
        select: { id: true },
      });
      if (sameEmail) {
        throw new ConflictException('Email này đã được dùng cho một tài khoản khác.');
      }
    }
    return samePhone;
  }
}
