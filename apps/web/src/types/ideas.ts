// Khớp với DTO và view của apps/api/src/ideas (ideas.schemas.ts, ideas.service.ts).

export type IdeaStatus = "pending" | "reviewing" | "resolved" | "rejected";

export const IDEA_TITLE_MAX = 200;
export const IDEA_BODY_MAX = 5000;
/** Giới hạn tối đa mỗi trang theo listIdeasQuerySchema (apps/api/src/ideas/ideas.schemas.ts). */
export const IDEA_MAX_PAGE_SIZE = 50;

export interface IdeaBranchRef {
  id: string;
  code: string;
  name: string;
}

export interface IdeaUserRef {
  id: string;
  fullName: string | null;
  memberCode: string;
}

export interface IdeaView {
  id: string;
  title: string;
  body: string;
  status: IdeaStatus;
  /** null = ý tưởng toàn chuỗi. */
  branch: IdeaBranchRef | null;
  author: IdeaUserRef;
  resolvedBy: IdeaUserRef | null;
  resolvedAt: string | null;
  deletedBy: IdeaUserRef | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaPage {
  items: IdeaView[];
  total: number;
  page: number;
  pageSize: number;
}

/** Bộ lọc gọi GET /ideas. */
export interface ListIdeasParams {
  status?: IdeaStatus;
  /** UUID chi nhánh hoặc "chain" (bài toàn chuỗi). Bỏ trống = tất cả. */
  branchId?: string;
  includeDeleted?: boolean;
  page?: number;
  pageSize?: number;
}

export interface CreateIdeaPayload {
  title: string;
  body: string;
  branchId: string | null;
}

/** Tác giả chỉ sửa được title / body khi bài còn pending; backend dùng .strict(). */
export interface UpdateIdeaPayload {
  title?: string;
  body?: string;
}

export interface UpdateIdeaStatusPayload {
  status: IdeaStatus;
}
