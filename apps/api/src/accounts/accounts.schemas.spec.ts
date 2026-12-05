import {
  createStaffAccountSchema,
  customerLookupQuerySchema,
  grantRoleSchema,
  registerCustomerSchema,
  updateAccountSchema,
} from './accounts.schemas';
import { rolesAllowedToManage } from './accounts.service';

describe('customerLookupQuerySchema', () => {
  it('cần đúng một trong hai: phone hoặc memberCode', () => {
    expect(customerLookupQuerySchema.parse({ phone: ' 0901234567 ' })).toEqual({ phone: '0901234567' });
    expect(customerLookupQuerySchema.parse({ memberCode: 'bsm-0011' })).toEqual({ memberCode: 'BSM-0011' });
    expect(customerLookupQuerySchema.safeParse({}).success).toBe(false);
    expect(customerLookupQuerySchema.safeParse({ phone: '0901234567', memberCode: 'BSM-0011' }).success).toBe(false);
  });
});

describe('registerCustomerSchema', () => {
  const body = { fullName: 'Nguyễn Văn A', phone: '0901234567', password: 'test-1234' };

  it('bắt buộc họ tên, SĐT, mật khẩu ≥ 8 ký tự; email chuẩn hóa chữ thường', () => {
    expect(registerCustomerSchema.parse({ ...body, email: ' A@Example.COM ' }).email).toBe('a@example.com');
    expect(registerCustomerSchema.safeParse({ ...body, phone: undefined }).success).toBe(false);
    expect(registerCustomerSchema.safeParse({ ...body, password: '1234567' }).success).toBe(false);
    expect(registerCustomerSchema.safeParse({ ...body, email: 'khong-phai-email' }).success).toBe(false);
  });

  it('không nhận trường lạ (vd. tự gán vai trò)', () => {
    expect(registerCustomerSchema.safeParse({ ...body, role: 'owner' }).success).toBe(false);
  });
});

describe('createStaffAccountSchema', () => {
  it('cần SĐT hoặc email; vai trò mặc định staff; không cấp owner/customer', () => {
    const base = { fullName: 'Trần B', password: 'test-1234' };
    expect(createStaffAccountSchema.safeParse(base).success).toBe(false);
    expect(createStaffAccountSchema.parse({ ...base, phone: '0907654321' }).role).toBe('staff');
    expect(createStaffAccountSchema.safeParse({ ...base, phone: '0907654321', role: 'owner' }).success).toBe(false);
    expect(grantRoleSchema.safeParse({ userId: '00000000-0000-4000-c000-000000000011', role: 'customer' }).success).toBe(
      false,
    );
  });
});

describe('updateAccountSchema', () => {
  it('cần ít nhất một trường; null = xóa SĐT/email', () => {
    expect(updateAccountSchema.safeParse({}).success).toBe(false);
    expect(updateAccountSchema.parse({ email: null })).toEqual({ email: null });
  });
});

describe('rolesAllowedToManage', () => {
  it('vai trò staff: quản lý hoặc chủ chuỗi; vai trò quản lý chi nhánh: chỉ chủ chuỗi', () => {
    expect(rolesAllowedToManage('staff')).toEqual(['owner', 'branch_manager']);
    expect(rolesAllowedToManage('branch_manager')).toEqual(['owner']);
  });
});
