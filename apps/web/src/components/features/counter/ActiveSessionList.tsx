"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SeatSession } from "@/types/seat-sessions";
import { formatDuration, formatTime } from "../billing/format";
import { SEATING_LABELS, formatDay } from "../pricing/format";
import type { CloseKind } from "./CloseSessionDialog";

/** Giờ hiện tại, cập nhật mỗi phút để cột "đã ngồi" tự tăng. */
function useNowEachMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Các phiên đang mở ở chi nhánh (cũ nhất trước) kèm nút check-out, đóng thủ công, hủy. */
export function ActiveSessionList({
  sessions,
  onCheckOut,
  onClose,
}: {
  sessions: SeatSession[];
  onCheckOut: (session: SeatSession) => void;
  onClose: (kind: CloseKind, session: SeatSession) => void;
}) {
  const now = useNowEachMinute();
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const shown = q
    ? sessions.filter((s) =>
        [s.customer.fullName, s.customer.phone, s.customer.memberCode].some((v) => v?.toLowerCase().includes(q)),
      )
    : sessions;

  if (sessions.length === 0) return <p className="text-sm text-neutral-600">Chưa có khách nào đang ngồi.</p>;

  return (
    <div className="flex flex-col gap-3">
      {sessions.length > 5 && (
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Lọc theo tên, SĐT, mã thành viên"
          className="h-9 w-full rounded-[4px] border border-hairline bg-white px-3 text-sm focus:border-ink focus:outline-none sm:max-w-xs"
        />
      )}
      <ul className="flex flex-col divide-y divide-hairline border border-hairline">
        {shown.map((session) => (
          <li key={session.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm">
                <span className="font-semibold">{session.customer.fullName ?? "Khách"}</span>{" "}
                <span className="font-mono text-xs text-neutral-600">{session.customer.memberCode}</span>
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge>{SEATING_LABELS[session.seatingType]}</Badge>
                {session.membership && (
                  <Badge variant="available">Gói đến {formatDay(session.membership.endsOn)}</Badge>
                )}
                {session.customer.isGuest && <Badge>Vãng lai</Badge>}
                <span className="font-mono text-xs text-neutral-600">
                  Vào {formatTime(session.startedAt)} · {formatDuration(session.startedAt, now)}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="h-9 px-4" onClick={() => onCheckOut(session)}>
                Check-out
              </Button>
              <Button variant="outline" className="h-9 px-4" onClick={() => onClose("manual", session)}>
                Đóng thủ công
              </Button>
              <Button variant="outline" className="h-9 px-4" onClick={() => onClose("void", session)}>
                Hủy
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {q && shown.length === 0 && <p className="text-sm text-neutral-600">Không có phiên khớp “{filter}”.</p>}
    </div>
  );
}
