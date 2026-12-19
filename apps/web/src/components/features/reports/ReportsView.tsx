"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { BranchFolderTabs, useSelectedBranchCode } from "@/components/layout/BranchFolderTabs";
import { Button } from "@/components/ui/button";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { hasRoleAt, MANAGER_ROLES } from "@/lib/roles";
import { cn } from "@/lib/utils";
import type { CurrentUser } from "@/types/auth";
import type { ReportGranularity, ReportOverview } from "@/types/reports";
import { useActiveBranches } from "../branches/useActiveBranches";
import { KpiRow } from "./KpiRow";
import { ReportCharts } from "./ReportCharts";
import { ReportFilters } from "./ReportFilters";
import { presetRange, rangeProblem, todayInVietnam, type RangePreset } from "./report-format";

/** Vai trò quản lý toàn chuỗi (chủ chuỗi, hoặc quản lý không gắn chi nhánh): được xem báo cáo toàn chuỗi. */
function isChainManager(user: CurrentUser): boolean {
  return user.roles.some((r) => MANAGER_ROLES.includes(r.role) && r.branch === null);
}

/** Sau vài giây vẫn chưa có dữ liệu: nhiều khả năng máy chủ Render đang khởi động lại. */
function useSlow(loading: boolean, ms = 6000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), ms);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [loading, ms]);
  return slow;
}

/**
 * G. Báo cáo doanh thu và công suất cho chủ chuỗi và quản lý chi nhánh. Chọn chi nhánh bằng `?branch=`; không có
 * `?branch=` là toàn chuỗi (chỉ vai trò toàn chuỗi). Quản lý một chi nhánh mặc định xem chi nhánh của mình.
 * Quyền thật do API (403) và RLS quyết định. Dùng useSearchParams (qua BranchFolderTabs): trang phải bọc trong
 * <Suspense>.
 */
export function ReportsView({ user }: { user: CurrentUser }) {
  const selectedCode = useSelectedBranchCode();
  const branches = useActiveBranches();
  const chainWide = isChainManager(user);
  const managed = (branches.data ?? []).filter((b) => hasRoleAt(user, MANAGER_ROLES, b.id));
  const urlBranch = selectedCode ? branches.data?.find((b) => b.code === selectedCode) : undefined;
  const unknownCode = selectedCode !== null && branches.data !== undefined && urlBranch === undefined;
  // Chi nhánh trên URL được gọi thẳng (kể cả không được giao: API trả 403 và trang hiện lỗi).
  const branch = urlBranch ?? (chainWide ? undefined : managed[0]);
  const scopeReady = branches.data !== undefined && !unknownCode && (branch !== undefined || chainWide);

  const [today] = useState(todayInVietnam);
  const [preset, setPreset] = useState<RangePreset | null>("30d");
  const [range, setRange] = useState(() => presetRange("30d", today));
  const [granularity, setGranularity] = useState<ReportGranularity>("day");
  const problem = rangeProblem(range.from, range.to);

  const path = branch ? `/branches/${branch.id}/reports/overview` : "/reports/overview";
  const query = new URLSearchParams({ from: range.from, to: range.to, granularity }).toString();
  const report = useQuery({
    queryKey: ["reports", branch?.id ?? "chain", range.from, range.to, granularity],
    queryFn: () => apiFetch<ReportOverview>(`${path}?${query}`),
    enabled: scopeReady && problem === null,
    placeholderData: keepPreviousData,
  });
  const slow = useSlow(report.isPending && report.fetchStatus === "fetching");

  const data = report.data;
  const isEmpty =
    data !== undefined &&
    data.revenue.total === 0 &&
    data.revenue.unpaid.count === 0 &&
    data.occupancy.sessionCount === 0 &&
    data.occupancy.usedSeatHours === 0;

  return (
    <section className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold">
        Báo cáo doanh thu &amp; công suất
        <InfoTooltip label="Giải thích báo cáo" className="ml-2 -translate-y-0.5">
          Doanh thu tính các hóa đơn đã thu, theo ngày thu tiền; công suất tính từ các phiên ngồi (bỏ phiên hủy) trên
          sức chứa hiện tại. Ngày theo giờ Việt Nam. Chi nhánh đã khóa không có trong báo cáo. Bấm nút “i” cạnh từng
          mục để xem cách tính.
        </InfoTooltip>
      </h1>

      {branches.isError ? (
        <ErrorBox message={branches.error.message} onRetry={() => void branches.refetch()} />
      ) : branches.data && !chainWide && managed.length === 0 ? (
        <p className="border border-hairline bg-white p-5 text-sm text-neutral-600">
          Bạn chưa có vai trò quản lý ở chi nhánh nào đang hoạt động.
        </p>
      ) : (
        <div className="flex min-w-0 flex-col">
          <BranchFolderTabs
            branches={managed.map((b) => ({ code: b.code, name: b.name }))}
            allLabel={chainWide ? "Toàn chuỗi" : undefined}
            fallbackCode={chainWide ? undefined : branch?.code}
          />
          <div className="flex min-w-0 flex-col gap-5 border border-hairline bg-white p-4 sm:p-5">
            <ReportFilters
              from={range.from}
              to={range.to}
              today={today}
              preset={preset}
              granularity={granularity}
              problem={problem}
              onPreset={(p) => {
                setPreset(p);
                setRange(presetRange(p, today));
              }}
              onRange={(from, to) => {
                setPreset(null);
                setRange({ from, to });
              }}
              onGranularity={setGranularity}
            />

            {unknownCode ? (
              <p role="alert" className="text-sm text-signal">
                Không tìm thấy chi nhánh <span className="font-mono">{selectedCode}</span> đang hoạt động.
              </p>
            ) : report.isError ? (
              <ErrorBox message={report.error.message} onRetry={() => void report.refetch()} />
            ) : !data ? (
              problem ? null : <ReportSkeleton slow={slow} />
            ) : isEmpty ? (
              <div className="flex flex-col items-center gap-1 border border-dashed border-hairline bg-blueprint px-4 py-12 text-center">
                <p className="font-semibold">Chưa có số liệu trong khoảng này</p>
                <p className="max-w-md text-sm text-neutral-600">
                  Không có hóa đơn đã thu, hóa đơn chưa thu hay phiên ngồi nào. Thử chọn khoảng ngày khác hoặc chi nhánh khác.
                </p>
              </div>
            ) : (
              <div
                aria-busy={report.isPlaceholderData}
                className={cn("flex flex-col gap-4 transition-opacity", report.isPlaceholderData && "opacity-60")}
              >
                <KpiRow report={data} />
                <ReportCharts report={data} scope={branch?.code ?? "toan-chuoi"} />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Khung giữ chỗ đúng bố cục thật (ô số liệu + biểu đồ), kèm thông báo khi máy chủ đang khởi động. */
function ReportSkeleton({ slow }: { slow: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]">
        <Skeleton className="col-span-2 h-[5.5rem] md:col-span-4 xl:col-span-1" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[5.5rem]" />
        ))}
      </div>
      <Skeleton className="h-[19rem] w-full" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-[19rem]" />
        <Skeleton className="h-[19rem]" />
      </div>
      <p role="status" className="text-sm text-neutral-600">
        Đang kết nối máy chủ Basement...
        {slow && " Máy chủ có thể đang khởi động lại sau thời gian nghỉ (khoảng 30–50 giây), vui lòng chờ."}
      </p>
    </div>
  );
}

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 border border-hairline bg-white p-5">
      <p role="alert" className="text-sm text-signal">
        {message}
      </p>
      <Button onClick={onRetry}>Thử lại</Button>
    </div>
  );
}
