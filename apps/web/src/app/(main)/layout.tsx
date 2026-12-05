import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";

/** Mọi trang trong nhóm (main) dùng chung thanh trên + sidebar. Trang /login nằm ngoài nhóm nên không có khung này. */
export default function MainLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
