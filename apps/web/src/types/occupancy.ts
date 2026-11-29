// Khớp với apps/api/src/occupancy/occupancy.types.ts (PublicOccupancy).

export interface BranchOccupancy {
  branchId: string;
  branchCode: string;
  branchName: string;
  capacity: number;
  /** Số phiên ngồi đang mở. */
  activeSessions: number;
  /** capacity − activeSessions. Có thể âm nếu quản lý giảm sức chứa khi còn khách. */
  freeSeats: number;
}

/** Nội dung của GET /occupancy và của sự kiện WebSocket `occupancy`. */
export interface Occupancy {
  branches: BranchOccupancy[];
  /** Lúc máy chủ đếm (ISO 8601). */
  observedAt: string;
}
