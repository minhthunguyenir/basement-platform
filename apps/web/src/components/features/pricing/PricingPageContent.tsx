"use client";

import { STAFF_ROLES } from "@/lib/roles";
import { RoleGate } from "../auth/RoleGate";
import { PriceTableView } from "./PriceTableView";

export function PricingPageContent() {
  return <RoleGate roles={STAFF_ROLES}>{(user) => <PriceTableView user={user} />}</RoleGate>;
}
