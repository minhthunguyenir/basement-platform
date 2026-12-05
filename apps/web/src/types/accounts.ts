// Khớp với DTO của apps/api/src/accounts (account-view.ts, accounts.schemas.ts).
import type { UserRoleName } from "./auth";

export interface AccountRole {
  id: string;
  role: UserRoleName;
  /** null = toàn chuỗi. */
  branch: { id: string; code: string; name: string } | null;
}

export interface Account {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  memberCode: string;
  isGuest: boolean;
  createdAt: string;
  /** null = đang hoạt động. */
  lockedAt: string | null;
  /** Chỉ gồm vai trò người xem được xem (quản lý chi nhánh chỉ thấy vai trò tại chi nhánh mình). */
  roles: AccountRole[];
}

export type GrantableRole = "staff" | "branch_manager";

export interface CreateStaffAccountPayload {
  fullName: string;
  phone?: string;
  email?: string;
  password: string;
  role: GrantableRole;
}

export interface UpdateAccountPayload {
  fullName?: string;
  phone?: string | null;
  email?: string | null;
}

export interface Customer {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  memberCode: string;
  isGuest: boolean;
}

export interface CustomerLookupResponse {
  customer: Customer | null;
}

export interface RegisterCustomerPayload {
  fullName: string;
  phone: string;
  email?: string;
  password: string;
}

export interface RegisterCustomerResponse {
  customer: Customer;
  /** true: đã nâng khách vãng lai cùng số điện thoại (giữ mã thành viên cũ). */
  upgraded: boolean;
}
