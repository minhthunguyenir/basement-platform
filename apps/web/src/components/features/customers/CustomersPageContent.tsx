"use client";

import { STAFF_ROLES } from "@/lib/roles";
import { RoleGate } from "../auth/RoleGate";
import { CustomersView } from "./CustomersView";

export function CustomersPageContent() {
  return <RoleGate roles={STAFF_ROLES}>{() => <CustomersView />}</RoleGate>;
}
