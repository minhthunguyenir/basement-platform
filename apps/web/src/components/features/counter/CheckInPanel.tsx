"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { ApiError, apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { SeatingType } from "@/types/pricing";
import type { CheckInPayload, SeatSession } from "@/types/seat-sessions";
import { SEATING_LABELS, formatDay } from "../pricing/format";
import { CameraScanDialog } from "./CameraScanDialog";

const PHONE = /^\+?[0-9]{8,15}$/;

/**
 * Ô check-in ở quầy. Máy quét USB "gõ" mã thành viên vào ô rồi nhấn Enter; cũng gõ tay hoặc quét camera được.
 * Mã đã có phiên mở ở chi nhánh này thì mở check-out (khách về) thay vì check-in.
 */
export function CheckInPanel({
  branchId,
  onCheckOut,
}: {
  branchId: string;
  onCheckOut: (session: SeatSession) => void;
}) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [seatingType, setSeatingType] = useState<SeatingType>("no_laptop");
  const [guestOpen, setGuestOpen] = useState(false);
  const [guestPhone, setGuestPhone] = useState("");
  const [guestName, setGuestName] = useState("");
  const [camera, setCamera] = useState(false);

  const refreshSessions = () => queryClient.invalidateQueries({ queryKey: ["seat-sessions", "active", branchId] });

  const checkIn = useMutation({
    mutationFn: async (payload: CheckInPayload) => {
      // Quét mã của khách đang ngồi ở chi nhánh này: đó là lúc khách về.
      if (payload.memberCode) {
        const open = await apiFetch<SeatSession[]>(
          `/branches/${branchId}/seat-sessions/active?${new URLSearchParams({ memberCode: payload.memberCode })}`,
        );
        if (open[0]) return { kind: "check-out" as const, session: open[0] };
      }
      const session = await apiFetch<SeatSession>(`/branches/${branchId}/seat-sessions`, { method: "POST", body: payload });
      return { kind: "check-in" as const, session };
    },
    onSuccess: async (result) => {
      if (result.kind === "check-out") {
        onCheckOut(result.session);
      } else {
        const { session } = result;
        toast.success(`Đã check-in ${session.customer.fullName ?? session.customer.memberCode}`, {
          description: `${SEATING_LABELS[session.seatingType]} · ${
            session.membership ? `Có gói tháng đến ${formatDay(session.membership.endsOn)}` : "Tính tiền theo giờ"
          }`,
        });
        setGuestOpen(false);
        setGuestPhone("");
        setGuestName("");
        await refreshSessions();
      }
      setCode("");
      inputRef.current?.focus();
    },
    onError: async (error) => {
      toast.error(error.message);
      // 409: hết chỗ hoặc khách vừa được quầy khác mở phiên; tải lại danh sách cho đúng.
      if (error instanceof ApiError && error.status === 409) await refreshSessions();
      inputRef.current?.select();
    },
  });

  function submitCode(raw: string) {
    // Không khóa ô nhập khi đang gửi (để giữ con trỏ cho lần quét sau); chỉ bỏ qua lần Enter trùng.
    if (checkIn.isPending) return;
    const memberCode = raw.trim().toUpperCase();
    if (!memberCode) return toast.error("Quét QR hoặc gõ mã thành viên của khách.");
    if (PHONE.test(memberCode)) {
      return toast.error("Đây là số điện thoại. Khách có tài khoản: quét mã thành viên. Khách vãng lai: bấm “Khách vãng lai”.");
    }
    checkIn.mutate({ seatingType, memberCode });
  }

  function submitGuest(event: FormEvent) {
    event.preventDefault();
    const phone = guestPhone.replace(/[\s.]/g, "");
    const fullName = guestName.trim();
    if (!phone && !fullName) return toast.error("Khách vãng lai cần số điện thoại hoặc họ tên.");
    if (phone && !PHONE.test(phone)) return toast.error("Số điện thoại không hợp lệ.");
    checkIn.mutate({ seatingType, guest: { phone: phone || undefined, fullName: fullName || undefined } });
  }

  return (
    <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-1 text-sm font-semibold">Hình thức ngồi (chọn trước khi quét)</legend>
        <div className="grid grid-cols-2 gap-2 sm:max-w-md">
          {(Object.keys(SEATING_LABELS) as SeatingType[]).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={type === seatingType}
              onClick={() => setSeatingType(type)}
              className={cn(
                "rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
                type === seatingType ? "border-ink bg-ink text-white" : "border-hairline bg-white text-ink hover:bg-concrete",
              )}
            >
              {SEATING_LABELS[type]}
            </button>
          ))}
        </div>
      </fieldset>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitCode(code);
        }}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <Field
          label="Mã thành viên"
          hint="Máy quét tự nhấn Enter. Quét mã của khách đang ngồi để check-out."
          className="flex-1"
        >
          <Input
            ref={inputRef}
            className="font-mono text-lg"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="BSM-…"
            autoComplete="off"
            autoFocus
          />
        </Field>
        <div className="flex gap-2">
          <Button type="submit" disabled={checkIn.isPending}>
            {checkIn.isPending ? "Đang xử lý..." : "Check-in / Check-out"}
          </Button>
          <Button variant="outline" onClick={() => setCamera(true)} disabled={checkIn.isPending}>
            Camera
          </Button>
        </div>
      </form>

      <div className="border-t border-hairline pt-3">
        {guestOpen ? (
          <form onSubmit={submitGuest} className="flex flex-col gap-3">
            <p className="text-sm font-semibold">Khách vãng lai (không có tài khoản)</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Số điện thoại" hint="Cùng số với lần trước thì dùng lại khách cũ.">
                <Input className="font-mono" inputMode="tel" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} />
              </Field>
              <Field label="Họ tên">
                <Input value={guestName} onChange={(e) => setGuestName(e.target.value)} maxLength={200} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={checkIn.isPending}>
                Check-in khách vãng lai
              </Button>
              <Button variant="outline" onClick={() => setGuestOpen(false)}>
                Đóng
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="outline" className="h-9 px-4" onClick={() => setGuestOpen(true)}>
            Khách vãng lai
          </Button>
        )}
      </div>

      {camera && (
        <CameraScanDialog
          onClose={() => setCamera(false)}
          onResult={(scanned) => {
            setCamera(false);
            setCode(scanned);
            submitCode(scanned);
          }}
        />
      )}
    </div>
  );
}
