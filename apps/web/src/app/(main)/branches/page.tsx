import type { Metadata } from "next";
import { BranchesView } from "@/components/features/branches/BranchesView";

export const metadata: Metadata = { title: "Chi nhánh · Basement" };

export default function BranchesPage() {
  return <BranchesView />;
}
