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

// ---------- Quản lý khách hàng (apps/api/src/accounts/customer-directory.service.ts) ----------

export interface BranchRef {
  id: string;
  code: string;
  name: string;
}

export interface CustomerSummary extends Customer {
  createdAt: string;
  /** null = đang hoạt động. */
  lockedAt: string | null;
  /** Gói còn hiệu lực hôm nay; `endsOn` dạng YYYY-MM-DD, tính cả ngày cuối. */
  activeMembership: { id: string; endsOn: string } | null;
  /** Lần check-in gần nhất, chỉ tính chi nhánh người xem được xem. */
  lastVisitAt: string | null;
}

export interface CustomerDetail extends CustomerSummary {
  /** Phiên đang mở ở bất kỳ chi nhánh nào. */
  activeSession: { branch: BranchRef; startedAt: string } | null;
}

export interface CustomerSession {
  id: string;
  branch: BranchRef;
  seatingType: "laptop" | "no_laptop";
  status: "active" | "closed" | "void";
  startedAt: string;
  endedAt: string | null;
  closeType: "normal" | "manual" | null;
  closeReason: string | null;
  voidReason: string | null;
  coveredByMembership: boolean;
  invoice: { id: string; code: string; totalAmount: number; status: InvoiceStatus } | null;
}

export type InvoiceStatus = "unpaid" | "paid" | "cancelled";

export interface CustomerInvoice {
  id: string;
  code: string;
  branch: BranchRef;
  /** seat = phiên ngồi, membership = gói tháng, order = đơn canteen (thu ở Quầy bán hàng). */
  kind: "seat" | "membership" | "order";
  totalAmount: number;
  status: InvoiceStatus;
  paidAt: string | null;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type CustomerTypeFilter = "member" | "guest";
export type CustomerMembershipFilter = "active" | "none";
export type CustomerStatusFilter = "active" | "locked";

export interface UpdateCustomerPayload {
  fullName?: string;
  phone?: string | null;
  email?: string | null;
}
