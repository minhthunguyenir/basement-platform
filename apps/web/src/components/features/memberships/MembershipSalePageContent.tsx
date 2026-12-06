"use client";

import { STAFF_ROLES } from "@/lib/roles";
import { RoleGate } from "../auth/RoleGate";
import { MembershipSaleView } from "./MembershipSaleView";

export function MembershipSalePageContent() {
  return <RoleGate roles={STAFF_ROLES}>{(user) => <MembershipSaleView user={user} />}</RoleGate>;
}
