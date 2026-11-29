import { z } from 'zod';

/** Số chỗ của một chi nhánh tại một thời điểm (lấy từ app.branch_occupancy()). */
export const branchOccupancySchema = z.object({
  branchId: z.guid(),
  branchCode: z.string(),
  branchName: z.string(),
  capacity: z.number().int(),
  activeSessions: z.number().int(),
  /** capacity − số phiên đang mở. Có thể âm nếu quản lý giảm sức chứa khi còn khách. */
  freeSeats: z.number().int(),
});
export type BranchOccupancy = z.infer<typeof branchOccupancySchema>;

/** Số chỗ của mọi chi nhánh trong một tổ chức. Đây cũng là nội dung tin trên kênh Pub/Sub. */
export const occupancySnapshotSchema = z.object({
  organizationId: z.guid(),
  branches: z.array(branchOccupancySchema),
  /** Lúc DB đếm (giờ của DB, ISO 8601). Dùng để bỏ qua tin cũ đến muộn. */
  observedAt: z.iso.datetime(),
});
export type OccupancySnapshot = z.infer<typeof occupancySnapshotSchema>;

/** Dữ liệu trả cho trình duyệt (REST và WebSocket): không kèm id tổ chức. */
export type PublicOccupancy = Omit<OccupancySnapshot, 'organizationId'>;

export function toPublicOccupancy(snapshot: OccupancySnapshot): PublicOccupancy {
  return { branches: snapshot.branches, observedAt: snapshot.observedAt };
}
