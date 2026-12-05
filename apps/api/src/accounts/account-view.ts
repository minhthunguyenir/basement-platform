import type { Prisma } from '@prisma/client';

/** Cột người dùng trả cho client (không có password_hash: basement_app không đọc được cột này). */
export const accountSelect = {
  id: true,
  full_name: true,
  phone: true,
  email: true,
  member_code: true,
  is_guest: true,
  created_at: true,
  deleted_at: true,
  // RLS chỉ trả vai trò người gọi được xem: quản lý chi nhánh chỉ thấy vai trò tại chi nhánh mình.
  user_roles: {
    where: { deleted_at: null },
    orderBy: [{ role: 'asc' }, { created_at: 'asc' }],
    select: { id: true, role: true, branches: { select: { id: true, code: true, name: true } } },
  },
} satisfies Prisma.usersSelect;

export type AccountRow = Prisma.usersGetPayload<{ select: typeof accountSelect }>;

export interface AccountRoleView {
  id: string;
  role: 'owner' | 'branch_manager' | 'staff' | 'customer';
  /** null = toàn chuỗi. */
  branch: { id: string; code: string; name: string } | null;
}

export interface AccountView {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  memberCode: string;
  isGuest: boolean;
  createdAt: Date;
  /** Thời điểm khóa (xóa mềm); null = đang hoạt động. */
  lockedAt: Date | null;
  /** Chỉ gồm vai trò người gọi được xem (RLS). */
  roles: AccountRoleView[];
}

export function toAccountView(row: AccountRow): AccountView {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    memberCode: row.member_code,
    isGuest: row.is_guest,
    createdAt: row.created_at,
    lockedAt: row.deleted_at,
    roles: row.user_roles.map((r) => ({ id: r.id, role: r.role, branch: r.branches })),
  };
}

/** Khách tìm thấy tại quầy (nhân viên không xem được vai trò của người khác, nên chỉ biết vãng lai hay có tài khoản). */
export const customerSelect = {
  id: true,
  full_name: true,
  phone: true,
  email: true,
  member_code: true,
  is_guest: true,
} satisfies Prisma.usersSelect;

export type CustomerRow = Prisma.usersGetPayload<{ select: typeof customerSelect }>;

export interface CustomerView {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  memberCode: string;
  isGuest: boolean;
}

export function toCustomerView(row: CustomerRow): CustomerView {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    memberCode: row.member_code,
    isGuest: row.is_guest,
  };
}
