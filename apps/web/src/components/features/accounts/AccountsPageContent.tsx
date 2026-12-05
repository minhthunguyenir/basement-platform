"use client";

import { MANAGER_ROLES } from "@/lib/roles";
import { RoleGate } from "../auth/RoleGate";
import { AccountsView } from "./AccountsView";

export function AccountsPageContent() {
  return <RoleGate roles={MANAGER_ROLES}>{(user) => <AccountsView user={user} />}</RoleGate>;
}
