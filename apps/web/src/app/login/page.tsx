import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/features/auth/LoginForm";

export const metadata: Metadata = {
  title: "Đăng nhập · Basement",
};

/** Ba điểm chính của sản phẩm, hiện ở phần giới thiệu bên trái (chỉ trên màn hình rộng). */
const HIGHLIGHTS = [
  {
    title: "Chỗ trống thời gian thực",
    description: "Biết ngay mỗi chi nhánh còn bao nhiêu chỗ, cập nhật khi khách vào ra.",
  },
  {
    title: "Check-in bằng mã QR",
    description: "Nhân viên quét mã thành viên tại quầy, tính tiền theo giờ hoặc gói tháng.",
  },
  {
    title: "Tìm sách thông minh",
    description: "Mô tả bằng tiếng Việt hoặc tiếng Anh, hệ thống gợi ý đầu sách phù hợp.",
  },
];

export default function LoginPage() {
  return (
    <main className="bg-blueprint-grid flex flex-1 items-center justify-center px-4 py-12 sm:px-8">
      <div className="grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16">
        <section className="flex w-full max-w-sm flex-col gap-5 justify-self-center lg:max-w-none lg:justify-self-stretch">
          <h1 className="text-5xl leading-none font-extrabold tracking-tighter text-ink sm:text-6xl lg:text-8xl">
            BASEMENT
          </h1>
          <span aria-hidden="true" className="h-1.5 w-16 bg-signal" />
          <p className="text-xl font-semibold text-ink sm:text-2xl">Quản lý chuỗi không gian tự học</p>
          <p className="max-w-md text-sm text-neutral-600 sm:text-base">
            Một hệ thống cho mọi chi nhánh: chỗ trống, check-in / check-out tại quầy, bán hàng và thư viện sách.
          </p>

          <ul className="mt-4 hidden max-w-xl flex-col border-t border-hairline lg:flex">
            {HIGHLIGHTS.map((item, index) => (
              <li key={item.title} className="flex gap-4 border-b border-hairline py-4">
                <span className="font-mono text-sm font-semibold text-signal">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="flex flex-col gap-0.5">
                  <p className="font-semibold text-ink">{item.title}</p>
                  <p className="text-sm text-neutral-600">{item.description}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <div className="w-full max-w-sm justify-self-center border border-hairline bg-white p-8 lg:justify-self-end">
          <h2 className="text-2xl font-bold">Đăng nhập</h2>
          <p className="mt-1 mb-6 text-sm text-neutral-600">Dùng email hoặc số điện thoại đã đăng ký.</p>
          <LoginForm />
          <Link
            href="/"
            className="mt-6 block border-t border-hairline pt-4 text-sm text-neutral-600 hover:text-ink"
          >
            ← Về trang chủ: xem chỗ trống (không cần đăng nhập)
          </Link>
        </div>
      </div>
    </main>
  );
}
