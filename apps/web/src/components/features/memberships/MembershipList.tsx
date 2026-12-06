import type { Membership } from "@/types/pricing";
import { formatDay } from "../pricing/format";

/** Gói `active` mà không còn hiệu lực hôm nay là gói đã hết hạn (gói luôn bắt đầu từ ngày bán). */
const STATUS: Record<Membership["status"], string> = {
  pending: "Chờ kích hoạt",
  active: "Đã hết hạn",
  cancelled: "Đã hủy",
};

function statusOf(m: Membership): { label: string; current: boolean } {
  if (m.activeToday) return { label: "Đang dùng", current: true };
  return { label: STATUS[m.status], current: false };
}

/** Danh sách gói đã mua (mới nhất trước), dùng ở quầy và trang tài khoản. */
export function MembershipList({ memberships, emptyText }: { memberships: Membership[]; emptyText: string }) {
  if (memberships.length === 0) return <p className="text-sm text-neutral-600">{emptyText}</p>;
  return (
    <ul className="flex flex-col divide-y divide-hairline border border-hairline">
      {memberships.map((m) => {
        const status = statusOf(m);
        return (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="flex flex-col">
              <span className="text-sm font-semibold">{m.planName}</span>
              <span className="font-mono text-xs text-neutral-600">
                {formatDay(m.startsOn)} – {formatDay(m.endsOn)}
              </span>
            </div>
            <span
              className={
                status.current
                  ? "rounded-full border border-signal px-3 py-0.5 text-xs font-semibold text-signal"
                  : "rounded-full border border-hairline bg-concrete px-3 py-0.5 text-xs text-neutral-600"
              }
            >
              {status.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
