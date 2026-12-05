// Khớp với DTO của apps/api/src/branches (branches.service.ts, branches.schemas.ts).

export interface OpeningHours {
  /** HH:MM */
  open: string;
  close: string;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string | null;
  timezone: string;
  capacity: number;
  openingHours: OpeningHours | null;
  /** VND */
  lateFeePerDay: number;
  /** VND */
  defaultDepositAmount: number;
  /** null = đang hoạt động. */
  lockedAt: string | null;
}

export interface BranchPayload {
  name?: string;
  address?: string | null;
  capacity?: number;
  openingHours?: OpeningHours | null;
  lateFeePerDay?: number;
  defaultDepositAmount?: number;
}

export interface CreateBranchPayload extends BranchPayload {
  code: string;
  name: string;
  capacity: number;
}
