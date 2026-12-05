import type { Metadata } from "next";
import { ChangePasswordForm } from "@/components/features/auth/ChangePasswordForm";

export const metadata: Metadata = { title: "Đổi mật khẩu · Basement" };

export default function ChangePasswordPage() {
  return <ChangePasswordForm />;
}
