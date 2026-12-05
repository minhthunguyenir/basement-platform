import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { AppProviders } from "@/components/layout/AppProviders";
import { SIDEBAR_PREFERENCE_SCRIPT } from "@/lib/sidebar-preference";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin", "vietnamese"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin", "vietnamese"],
});

export const metadata: Metadata = {
  title: "Basement",
  description: "Nền tảng quản lý không gian tự học đa chi nhánh",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: script trong <head> (data-sidebar-collapsed) và tiện ích trình duyệt (dịch trang,
    // dark mode...) thêm thuộc tính vào <html> trước khi React chạy. Chỉ bỏ qua khác biệt thuộc tính của riêng
    // thẻ này, không ảnh hưởng thẻ con.
    <html
      lang="vi"
      className={`${jakarta.variable} ${jetbrains.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Chạy lúc trình duyệt đọc HTML, trước lần vẽ đầu: áp lựa chọn đóng sidebar đã lưu, tránh nháy khi tải lại. */}
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_PREFERENCE_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
