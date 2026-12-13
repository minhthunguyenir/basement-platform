"use client";

import { STAFF_ROLES } from "@/lib/roles";
import { RoleGate } from "../auth/RoleGate";
import { CustomerDetailView } from "./CustomerDetailView";

export function CustomerDetailPageContent({ customerId }: { customerId: string }) {
  return (
    <RoleGate roles={STAFF_ROLES}>{(user) => <CustomerDetailView user={user} customerId={customerId} />}</RoleGate>
  );
}
