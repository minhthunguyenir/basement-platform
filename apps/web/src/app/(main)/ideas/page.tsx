import type { Metadata } from "next";
import { IdeasPageContent } from "@/components/features/ideas/IdeasPageContent";

export const metadata: Metadata = { title: "Bảng ý tưởng · Basement" };

export default function IdeasPage() {
  return <IdeasPageContent />;
}
