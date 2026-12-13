import {
  createStaffAccountSchema,
  customerInvoicesQuerySchema,
  customerLookupQuerySchema,
  listCustomersQuerySchema,
  updateCustomerSchema,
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

describe('listCustomersQuerySchema', () => {
  it('mặc định trang 1, 50 dòng, chỉ khách đang hoạt động; ép kiểu số từ query string', () => {
    expect(listCustomersQuerySchema.parse({})).toEqual({ status: 'active', page: 1, pageSize: 50 });
    expect(listCustomersQuerySchema.parse({ q: ' bsm-01 ', page: '3', pageSize: '20' })).toMatchObject({
      q: 'bsm-01',
      page: 3,
      pageSize: 20,
    });
  });

  it('từ chối giá trị lọc lạ, trang ≤ 0, quá 100 dòng và trường lạ', () => {
    expect(listCustomersQuerySchema.safeParse({ type: 'staff' }).success).toBe(false);
    expect(listCustomersQuerySchema.safeParse({ membership: 'expired' }).success).toBe(false);
    expect(listCustomersQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(listCustomersQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
    expect(listCustomersQuerySchema.safeParse({ role: 'staff' }).success).toBe(false);
  });
});

describe('customerInvoicesQuerySchema', () => {
  it('mặc định 20 dòng; lọc chi nhánh (UUID) và trạng thái hóa đơn', () => {
    expect(customerInvoicesQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(customerInvoicesQuerySchema.parse({ status: 'unpaid' }).status).toBe('unpaid');
    expect(customerInvoicesQuerySchema.safeParse({ branchId: 'HCM' }).success).toBe(false);
    expect(customerInvoicesQuerySchema.safeParse({ status: 'draft' }).success).toBe(false);
  });
});

describe('updateCustomerSchema', () => {
  it('cần ít nhất một trường; null để xóa SĐT/email; không nhận trường lạ', () => {
    expect(updateCustomerSchema.safeParse({}).success).toBe(false);
    expect(updateCustomerSchema.parse({ phone: null })).toEqual({ phone: null });
    expect(updateCustomerSchema.safeParse({ fullName: '  ' }).success).toBe(false);
    expect(updateCustomerSchema.safeParse({ isGuest: false }).success).toBe(false);
  });
});
