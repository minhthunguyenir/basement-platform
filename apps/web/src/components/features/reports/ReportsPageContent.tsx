"use client";

import { MANAGER_ROLES } from "@/lib/roles";
import { RoleGate } from "../auth/RoleGate";
import { ReportsView } from "./ReportsView";

export function ReportsPageContent() {
  return <RoleGate roles={MANAGER_ROLES}>{(user) => <ReportsView user={user} />}</RoleGate>;
}
