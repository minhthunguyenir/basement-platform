"use client";

import { STAFF_ROLES } from "@/lib/roles";
import { RoleGate } from "../auth/RoleGate";
import { PosView } from "./PosView";

export function PosPageContent() {
  return <RoleGate roles={STAFF_ROLES}>{(user) => <PosView user={user} />}</RoleGate>;
}
