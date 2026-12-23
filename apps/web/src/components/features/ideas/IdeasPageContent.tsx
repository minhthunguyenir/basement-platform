"use client";

import { STAFF_ROLES } from "@/lib/roles";
import { RoleGate } from "../auth/RoleGate";
import { IdeasBoardView } from "./IdeasBoardView";

/** Khung trang Bảng ý tưởng: chỉ nhân viên trở lên (STAFF_ROLES), chặn khách hàng. */
export function IdeasPageContent() {
  return <RoleGate roles={STAFF_ROLES}>{(user) => <IdeasBoardView user={user} />}</RoleGate>;
}
