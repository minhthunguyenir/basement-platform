import type { Metadata } from "next";
import { AccountProfile } from "@/components/features/auth/AccountProfile";

export const metadata: Metadata = { title: "Tài khoản của tôi · Basement" };

export default function AccountPage() {
  return <AccountProfile />;
}
