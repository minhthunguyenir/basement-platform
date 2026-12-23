import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/features/auth/LoginForm";
import { BookShelf, PendantLamps } from "@/components/features/auth/LoginIllustration";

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
    <main className="relative isolate flex flex-1 items-center justify-center overflow-hidden bg-blueprint px-4 py-8 sm:px-8 sm:py-12">
      {/*
        Lưới nền chỉ để trang trí: mờ dần về giữa (mask) để không chạy xuyên qua chữ.
        Nội dung nằm trên khung nền đặc bên dưới nên đường lưới không lẫn với chữ và đường kẻ của form.
      */}
      <div
        aria-hidden="true"
        className="bg-blueprint-grid pointer-events-none absolute inset-0 -z-10 opacity-70 [mask-image:radial-gradient(ellipse_at_center,transparent_30%,black_85%)]"
      />

      <div className="grid w-full max-w-sm overflow-hidden rounded-[4px] border border-hairline bg-white shadow-[0_12px_32px_rgb(20_20_20/0.08)] sm:max-w-md lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_25rem]">
        <section className="relative isolate flex flex-col gap-4 overflow-hidden bg-ink/85 px-6 pt-7 pb-24 text-white sm:px-10 sm:pt-9 lg:justify-center lg:gap-5 lg:px-14 lg:pt-14 lg:pb-28">
          <PendantLamps className="pointer-events-none absolute top-0 right-2 -z-10 w-32 sm:right-2 sm:w-36 lg:right-4 lg:w-44" />
          <BookShelf className="pointer-events-none absolute inset-x-0 bottom-0 -z-10" />

          <p className="font-mono text-xs font-semibold tracking-widest text-white/60 uppercase">
            Không gian tự học
          </p>
          <h1 className="text-4xl leading-none font-extrabold tracking-tighter text-white sm:text-5xl lg:text-7xl">
            BASEMENT
          </h1>
          <span aria-hidden="true" className="h-1.5 w-14 rounded-full bg-signal" />
          <div className="flex flex-col gap-2">
            <p className="text-lg font-semibold text-white sm:text-xl">Quản lý chuỗi không gian tự học</p>
            <p className="hidden max-w-md text-sm leading-relaxed text-pretty text-white/70 sm:block sm:text-base">
              Một hệ thống cho mọi chi nhánh: chỗ trống, check-in / check-out tại quầy, bán hàng và thư viện sách.
            </p>
          </div>

          <ul className="mt-6 hidden flex-col gap-5 lg:flex">
            {HIGHLIGHTS.map((item, index) => (
              <li key={item.title} className="flex gap-4">
                <span className="shrink-0 font-mono text-sm font-semibold text-signal">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="flex flex-col gap-1">
                  <p className="font-semibold text-white">{item.title}</p>
                  <p className="text-sm leading-relaxed text-pretty text-white/70">{item.description}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col justify-center px-6 py-8 sm:px-10 sm:py-10 lg:px-12 lg:py-14">
          <h2 className="text-2xl font-bold text-ink">Đăng nhập</h2>
          <p className="mt-1 mb-7 text-sm text-neutral-600">Dùng email hoặc số điện thoại đã đăng ký.</p>
          <LoginForm />

          <div className="mt-8 flex items-center gap-3 text-xs text-neutral-600">
            <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
            <span>Không cần đăng nhập</span>
            <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
          </div>
          <Link
            href="/"
            className="mt-4 inline-flex h-11 items-center justify-center rounded-full border border-hairline px-6 text-sm font-semibold text-ink transition-colors hover:bg-concrete focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
          >
            Xem chỗ trống các chi nhánh
          </Link>
        </section>
      </div>
    </main>
  );
}
