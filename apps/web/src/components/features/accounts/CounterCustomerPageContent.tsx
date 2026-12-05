"use client";

import { STAFF_ROLES } from "@/lib/roles";
import { RoleGate } from "../auth/RoleGate";
import { CounterCustomerView } from "./CounterCustomerView";

export function CounterCustomerPageContent() {
  return <RoleGate roles={STAFF_ROLES}>{() => <CounterCustomerView />}</RoleGate>;
}
