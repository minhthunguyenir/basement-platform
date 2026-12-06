"use client";

import { STAFF_ROLES } from "@/lib/roles";
import { RoleGate } from "../auth/RoleGate";
import { CounterView } from "./CounterView";

export function CounterPageContent() {
  return <RoleGate roles={STAFF_ROLES}>{(user) => <CounterView user={user} />}</RoleGate>;
}
