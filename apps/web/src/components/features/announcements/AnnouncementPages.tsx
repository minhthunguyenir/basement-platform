"use client";

import { MANAGER_ROLES } from "@/lib/roles";
import type { UserRoleName } from "@/types/auth";
import { RoleGate } from "../auth/RoleGate";
import { AnnouncementFeedView } from "./AnnouncementFeedView";
import { AnnouncementManageView } from "./AnnouncementManageView";

/** Mọi vai trò đã đăng nhập (kể cả khách) đều có bảng tin. */
const ANY_ROLE: readonly UserRoleName[] = ["owner", "branch_manager", "staff", "customer"];

export function AnnouncementFeedPageContent() {
  return <RoleGate roles={ANY_ROLE}>{(user) => <AnnouncementFeedView user={user} />}</RoleGate>;
}

export function AnnouncementManagePageContent() {
  return <RoleGate roles={MANAGER_ROLES}>{(user) => <AnnouncementManageView user={user} />}</RoleGate>;
}
