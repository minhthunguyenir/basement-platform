"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

export interface BranchTab {
  code: string;
  name: string;
}

/** Mã chi nhánh đang chọn trên URL (`?branch=HCM`), hoặc null = tất cả. */
export function useSelectedBranchCode(): string | null {
  const value = useSearchParams().get("branch");
  return value ? value.toUpperCase() : null;
}

/**
 * Thanh chọn chi nhánh dạng Folder Tabs xếp lớp (FRONTEND_RULES mục 2–3). Tab đang chọn được lưu ở
 * tham số URL `?branch=`, nên tải lại trang hoặc gửi đường dẫn cho người khác vẫn giữ chi nhánh.
 * Component dùng useSearchParams: trang phải bọc nó trong <Suspense>.
 *
 * `fallbackCode`: trang luôn làm việc trên một chi nhánh (không có tab "Tất cả") và tự lấy chi nhánh này khi URL
 * chưa có `?branch=`, thì tab đó được tô như đang chọn.
 */
export function BranchFolderTabs({
  branches,
  allLabel,
  fallbackCode,
}: {
  branches: BranchTab[];
  allLabel?: string;
  fallbackCode?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selected = useSelectedBranchCode() ?? fallbackCode ?? null;

  function select(code: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (code) params.set("branch", code);
    else params.delete("branch");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  const tabs: { code: string | null; label: string; title: string }[] = [
    ...(allLabel ? [{ code: null, label: allLabel, title: allLabel }] : []),
    ...branches.map((branch, index) => ({
      code: branch.code,
      label: `[${String(index + 1).padStart(2, "0")} ${branch.code}]`,
      title: branch.name,
    })),
  ];

  return (
    <nav aria-label="Chọn chi nhánh" className="-mb-px flex gap-1 overflow-x-auto">
      {tabs.map((tab) => {
        const active = tab.code === selected;
        return (
          <button
            key={tab.code ?? "all"}
            type="button"
            title={tab.title}
            aria-current={active ? "page" : undefined}
            onClick={() => select(tab.code)}
            className={cn(
              "shrink-0 rounded-t-lg border border-b-0 px-4 py-2 font-mono text-xs transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
              active
                ? "border-hairline border-t-2 border-t-signal bg-white font-semibold text-ink"
                : "border-transparent bg-concrete text-neutral-600 hover:text-ink",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}
