"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import type { Membership } from "@/types/pricing";
import { formatDay } from "../pricing/format";
import { MembershipList } from "./MembershipList";

/** Gói tháng của người đang đăng nhập (GET /memberships/me), hiện ở trang tài khoản của khách. */
export function MyMemberships() {
  const memberships = useQuery({
    queryKey: ["memberships", "me"],
    queryFn: () => apiFetch<Membership[]>("/memberships/me"),
  });

  if (!memberships.data) {
    return memberships.isError ? (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-signal">
          {memberships.error.message}
        </p>
        <Button variant="outline" className="h-9 px-4" onClick={() => void memberships.refetch()}>
          Thử lại
        </Button>
      </div>
    ) : (
      <Skeleton className="h-16 w-full" />
    );
  }

  const current = memberships.data.find((m) => m.activeToday);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        {current ? (
          <>
            Gói đang dùng đến hết ngày <span className="font-mono font-semibold">{formatDay(current.endsOn)}</span>: ngồi
            không giới hạn giờ ở mọi chi nhánh, có hoặc không laptop.
          </>
        ) : (
          <span className="text-neutral-600">Bạn chưa có gói tháng đang dùng. Mua gói tại quầy bất kỳ chi nhánh nào.</span>
        )}
      </p>
      {memberships.data.length > 0 && <MembershipList memberships={memberships.data} emptyText="" />}
    </div>
  );
}
