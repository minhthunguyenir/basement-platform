"use client";

import { Toaster as SonnerToaster, toast } from "sonner";

/**
 * Thông báo nổi (Toast) dùng thư viện sonner, chỉnh theo FRONTEND_RULES mục 2: nền trắng, viền mảnh, góc bo nhẹ,
 * lỗi dùng màu Signal Orange. Gắn một lần ở AppProviders; gọi `toast.success(...)` / `toast.error(...)` ở mọi nơi.
 */
export function Toaster() {
  return (
    <SonnerToaster
      position="top-center"
      closeButton
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-[min(100vw-2rem,24rem)] items-start gap-3 rounded-[4px] border border-hairline border-l-4 border-l-ink bg-white p-4 font-sans text-sm text-ink shadow-[0_2px_8px_rgb(20_20_20/0.08)]",
          title: "font-semibold",
          description: "text-neutral-600",
          success: "border-l-available",
          error: "border-l-signal",
          closeButton:
            "order-last ml-auto rounded-full border border-hairline bg-white p-1 text-neutral-600 hover:text-ink",
        },
      }}
    />
  );
}

export { toast };
