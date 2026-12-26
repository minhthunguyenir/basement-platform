"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type {
  CustomerMembershipFilter,
  CustomerStatusFilter,
  CustomerSummary,
  CustomerTypeFilter,
  Page,
} from "@/types/accounts";
import { CustomerList } from "./CustomerList";
import { Pagination } from "./Pagination";

const PAGE_SIZE = 50;

interface Filters {
  q: string;
  type: CustomerTypeFilter | null;
  membership: CustomerMembershipFilter | null;
  status: CustomerStatusFilter;
  page: number;
}

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return allowed.includes(value as T) ? (value as T) : null;
}

/** Bộ lọc nằm trên URL, để quay lại từ trang chi tiết vẫn giữ nguyên danh sách đang xem. */
function readFilters(params: URLSearchParams): Filters {
  const page = Number(params.get("page"));
  return {
    q: params.get("q")?.trim() ?? "",
    type: pick(params.get("type"), ["member", "guest"] as const),
    membership: pick(params.get("membership"), ["active", "none"] as const),
    status: pick(params.get("status"), ["active", "locked"] as const) ?? "active",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

function toApiQuery(filters: Filters): string {
  const params = new URLSearchParams({ page: String(filters.page), pageSize: String(PAGE_SIZE) });
  if (filters.q) params.set("q", filters.q);
  if (filters.type) params.set("type", filters.type);
  if (filters.membership) params.set("membership", filters.membership);
  if (filters.status !== "active") params.set("status", filters.status);
  return params.toString();
}

function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T | null; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 font-mono text-xs text-neutral-600">{label}</span>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value ?? "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
              active ? "border-ink bg-ink text-white" : "border-hairline bg-white text-neutral-600 hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Danh sách khách hàng (mọi nhân viên): khách vãng lai và tài khoản khách của cả tổ chức.
 * Khách thuộc cấp tổ chức nên danh sách không lọc theo chi nhánh. Dùng useSearchParams: trang phải bọc trong <Suspense>.
 */
export function CustomersView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = readFilters(searchParams);
  const [searchInput, setSearchInput] = useState(filters.q);

  /** Đổi bộ lọc trên URL; đổi bất kỳ bộ lọc nào ngoài trang thì quay về trang 1. */
  function update(patch: Partial<Filters>) {
    const next = { ...filters, page: 1, ...patch };
    const params = new URLSearchParams();
    if (next.q) params.set("q", next.q);
    if (next.type) params.set("type", next.type);
    if (next.membership) params.set("membership", next.membership);
    if (next.status !== "active") params.set("status", next.status);
    if (next.page > 1) params.set("page", String(next.page));
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  useEffect(() => {
    const value = searchInput.trim();
    if (value === filters.q) return;
    const timer = setTimeout(() => update({ q: value }), 300);
    return () => clearTimeout(timer);
    // update đọc filters mới nhất qua closure; chỉ cần chạy lại khi ô tìm kiếm đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const customers = useQuery({
    queryKey: ["customers", "list", filters],
    queryFn: () => apiFetch<Page<CustomerSummary>>(`/customers?${toApiQuery(filters)}`),
    placeholderData: keepPreviousData,
  });

  const data = customers.data;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-2xl font-bold">
            Khách hàng
            <InfoTooltip label="Giải thích trang" className="ml-2 -translate-y-0.5">
              Khách vãng lai và tài khoản khách của cả chuỗi. Lịch sử ngồi và hóa đơn trong trang chi tiết chỉ gồm chi
              nhánh bạn được xem.
            </InfoTooltip>
          </h1>
        </div>
        <Link
          href="/counter/customers"
          className="inline-flex h-11 shrink-0 items-center self-start rounded-full md:self-auto bg-ink px-5 text-sm font-semibold text-white hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
        >
          Tạo tài khoản khách
        </Link>
      </div>

      <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Tìm khách
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tên, SĐT, email hoặc mã thành viên"
            type="search"
          />
        </label>
        <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:gap-x-6">
          <Chips
            label="Loại"
            value={filters.type}
            onChange={(type) => update({ type })}
            options={[
              { value: null, label: "Tất cả" },
              { value: "member", label: "Thành viên" },
              { value: "guest", label: "Vãng lai" },
            ]}
          />
          <Chips
            label="Gói tháng"
            value={filters.membership}
            onChange={(membership) => update({ membership })}
            options={[
              { value: null, label: "Tất cả" },
              { value: "active", label: "Còn hạn" },
              { value: "none", label: "Không có" },
            ]}
          />
          <Chips
            label="Trạng thái"
            value={filters.status}
            onChange={(status) => update({ status: status ?? "active" })}
            options={[
              { value: "active", label: "Hoạt động" },
              { value: "locked", label: "Đã khóa" },
            ]}
          />
        </div>

        {!data ? (
          customers.isError ? (
            <div className="flex flex-col items-start gap-3">
              <p role="alert" className="text-sm text-signal">
                {customers.error.message}
              </p>
              <Button onClick={() => void customers.refetch()}>Thử lại</Button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <p role="status" className="text-sm text-neutral-600">
                Đang kết nối máy chủ Basement...
              </p>
            </div>
          )
        ) : data.items.length === 0 ? (
          <p className="text-sm text-neutral-600">Không có khách nào khớp bộ lọc.</p>
        ) : (
          <div className={cn("flex flex-col gap-4", customers.isPlaceholderData && "opacity-60")}>
            <CustomerList customers={data.items} />
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              disabled={customers.isFetching}
              onChange={(page) => update({ page })}
            />
          </div>
        )}
      </div>
    </section>
  );
}
