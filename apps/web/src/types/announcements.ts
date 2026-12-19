// Khớp với DTO của apps/api/src/announcements (announcements.service.ts, announcements.schemas.ts).
import type { Page } from "./accounts";

export type AnnouncementAudience = "customers" | "staff" | "all";
export type AnnouncementStatus = "active" | "scheduled" | "expired" | "deleted";

export interface AnnouncementBranch {
  id: string;
  code: string;
  name: string;
}

/** Một bài trên bảng tin của người đọc. */
export interface Announcement {
  id: string;
  title: string;
  /** Văn bản thuần: giữ xuống dòng, URL http(s) hiện thành liên kết. */
  body: string;
  audience: AnnouncementAudience;
  /** null = toàn chuỗi. */
  branch: AnnouncementBranch | null;
  publishAt: string;
  expiresAt: string | null;
  isPinned: boolean;
  /** null = chưa đọc. */
  readAt: string | null;
}

export interface AnnouncementFeed extends Page<Announcement> {
  /** Số bài chưa đọc trong mọi bài đang thấy (không theo bộ lọc chi nhánh). */
  unreadCount: number;
}

/** Một bài trên trang quản lý của người soạn. */
export interface ManagedAnnouncement extends Omit<Announcement, "readAt"> {
  status: AnnouncementStatus;
  readCount: number;
  createdBy: { id: string; fullName: string | null };
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface AnnouncementReader {
  userId: string;
  fullName: string | null;
  memberCode: string;
  readAt: string;
}

export interface CreateAnnouncementPayload {
  title: string;
  body: string;
  audience: AnnouncementAudience;
  /** null = toàn chuỗi (chỉ chủ chuỗi/quản lý toàn chuỗi). */
  branchId: string | null;
  /** ISO có múi giờ; bỏ trống = đăng ngay. */
  publishAt?: string;
  expiresAt?: string | null;
  isPinned: boolean;
}

export type UpdateAnnouncementPayload = Partial<Omit<CreateAnnouncementPayload, "branchId">>;
