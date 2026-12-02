// Khớp với response của apps/api/src/book-loans (book-loans.service.ts, book-loans.schemas.ts).

export type LoanStatus = "active" | "returned" | "lost" | "cancelled";
export type LoanDisplayStatus = LoanStatus | "overdue";
export type LoanFilterStatus = "" | "active" | "overdue" | "completed" | "returned" | "lost";
export type DepositStatus = "held" | "refunded" | "forfeited";
export type DepositMethod = "cash" | "bank_transfer";
export type LoanType = "take_home" | "in_place";
export type SeatingType = "laptop" | "no_laptop";

export interface LoanSeatSession {
  id: string;
  status: "active" | "closed" | "void";
  seatingType: SeatingType;
  startedAt: string;
  endedAt: string | null;
}

export interface ActiveSessionOption {
  id: string;
  seatingType: SeatingType;
  startedAt: string;
  branch: { id: string; code: string; name: string };
}

export interface StaffRef {
  id: string;
  full_name: string | null;
  email: string | null;
}

export interface LoanStats {
  active: number;
  overdue: number;
  completed: number;
  totalLateFee: number;
}

export interface LoanItem {
  id: string;
  status: LoanStatus;
  displayStatus: LoanDisplayStatus;
  isOverdue: boolean;
  loanType: LoanType;
  seatSession: LoanSeatSession | null;
  loanedAt: string;
  dueAt: string;
  returnedAt: string | null;
  lateFeeAmount: number;
  depositAmount: number;
  depositStatus: DepositStatus | null;
  depositMethod: DepositMethod | null;
  refundAmount: number;
  issuedBy: StaffRef | null;
  receivedBy: StaffRef | null;
  createdAt: string;
  overdueDays: number;
  lateFeePerDay: number;
  estimatedLateFee: number;
  canRenew: boolean;
  branch: { id: string; code: string; name: string };
  copy: { id: string; barcode: string; status: string };
  book: { id: string; title: string; authors: string };
  customer: { id: string; full_name: string | null; email: string | null; member_code: string };
}

export interface ListLoansResponse {
  data: LoanItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface MemberOption {
  id: string;
  full_name: string | null;
  email: string | null;
  member_code: string;
}

export interface AvailableCopyOption {
  id: string;
  barcode: string;
  branches: { id: string; code: string; name: string };
  books: { title: string; authors: string };
}

export interface ReturnLoanPayload {
  result: "returned" | "lost";
  condition: "available" | "damaged";
  lateFeeAmount?: number;
}
