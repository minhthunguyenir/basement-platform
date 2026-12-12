import type { Metadata } from "next";
import { ChangePasswordForm } from "@/components/features/auth/ChangePasswordForm";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";

export const metadata: Metadata = { title: "Đổi mật khẩu · Basement" };

export default function ChangePasswordPage() {
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs items={[{ label: "Tài khoản của tôi", href: "/account" }, { label: "Đổi mật khẩu" }]} />
      <ChangePasswordForm />
    </div>
  );
}
