import type { AuthUserRole } from '../auth/auth.types';
import { branchRoleDenial, describeRoles, hasChainWideRole, MANAGER_ROLES, STAFF_ROLES } from './roles';

const A = { id: '00000000-0000-4000-b000-00000000000a', code: 'A', name: 'Chi nhánh A' };
const B = { id: '00000000-0000-4000-b000-00000000000b', code: 'B', name: 'Chi nhánh B' };

const owner: AuthUserRole[] = [{ role: 'owner', branch: null }];
const managerA: AuthUserRole[] = [{ role: 'branch_manager', branch: A }];
const staffA: AuthUserRole[] = [{ role: 'staff', branch: A }];
const chainStaff: AuthUserRole[] = [{ role: 'staff', branch: null }];
const customer: AuthUserRole[] = [{ role: 'customer', branch: null }];
const staffAndCustomer: AuthUserRole[] = [...customer, ...staffA];

describe('describeRoles', () => {
  it('nối tên vai trò tiếng Việt bằng "hoặc"', () => {
    expect(describeRoles(STAFF_ROLES)).toBe('chủ chuỗi, quản lý chi nhánh hoặc nhân viên');
    expect(describeRoles(MANAGER_ROLES)).toBe('chủ chuỗi hoặc quản lý chi nhánh');
    expect(describeRoles(['staff'])).toBe('nhân viên');
  });
});

describe('branchRoleDenial', () => {
  it.each([
    ['chủ chuỗi, chi nhánh A', owner, A.id],
    ['chủ chuỗi, chi nhánh B', owner, B.id],
    ['quản lý A, chi nhánh A', managerA, A.id],
    ['nhân viên A, chi nhánh A', staffA, A.id],
    ['nhân viên toàn chuỗi (branch NULL), chi nhánh B', chainStaff, B.id],
    ['vừa là khách vừa là nhân viên A, chi nhánh A', staffAndCustomer, A.id],
    ['nhân viên A, không chỉ định chi nhánh', staffA, undefined],
  ])('cho qua: %s', (_label, roles, branchId) => {
    expect(branchRoleDenial(roles, STAFF_ROLES, branchId)).toBeNull();
  });

  it('nhân viên A sang chi nhánh B: từ chối vì sai chi nhánh', () => {
    expect(branchRoleDenial(staffA, STAFF_ROLES, B.id)).toBe(
      'Bạn không có vai trò chủ chuỗi, quản lý chi nhánh hoặc nhân viên tại chi nhánh này.',
    );
  });

  it('vai trò khách hàng (branch NULL) không được tính là toàn chuỗi', () => {
    expect(branchRoleDenial(customer, STAFF_ROLES, A.id)).toBe(
      'Thao tác này cần vai trò chủ chuỗi, quản lý chi nhánh hoặc nhân viên.',
    );
    expect(branchRoleDenial(customer, STAFF_ROLES)).not.toBeNull();
  });

  it('nhân viên không qua được thao tác cần quản lý, kể cả ở chi nhánh mình', () => {
    expect(branchRoleDenial(staffA, MANAGER_ROLES, A.id)).toBe('Thao tác này cần vai trò chủ chuỗi hoặc quản lý chi nhánh.');
  });

  it('không có vai trò nào: từ chối', () => {
    expect(branchRoleDenial([], STAFF_ROLES, A.id)).not.toBeNull();
    expect(branchRoleDenial([], STAFF_ROLES)).not.toBeNull();
  });
});

describe('hasChainWideRole', () => {
  it('chủ chuỗi và quản lý toàn chuỗi (branch NULL) là toàn chuỗi', () => {
    expect(hasChainWideRole(owner, MANAGER_ROLES)).toBe(true);
    expect(hasChainWideRole([{ role: 'branch_manager', branch: null }], MANAGER_ROLES)).toBe(true);
  });

  it('quản lý một chi nhánh, nhân viên toàn chuỗi (khi chỉ cần quản lý) và khách: không', () => {
    expect(hasChainWideRole(managerA, MANAGER_ROLES)).toBe(false);
    expect(hasChainWideRole(chainStaff, MANAGER_ROLES)).toBe(false);
    expect(hasChainWideRole(customer, MANAGER_ROLES)).toBe(false);
  });
});
