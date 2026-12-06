"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { ApiError, apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { CustomerLookupResponse } from "@/types/accounts";
import type { Membership, SeatingType } from "@/types/pricing";
import type { CheckInPayload, SeatSession } from "@/types/seat-sessions";
import { SEATING_LABELS, formatDay } from "../pricing/format";
import { CameraScanDialog } from "./CameraScanDialog";
import { CheckInConfirmDialog, type CheckInCandidate } from "./CheckInConfirmDialog";

const PHONE = /^\+?[0-9]{8,15}$/;

/**
 * Ô check-in ở quầy. Máy quét USB "gõ" mã thành viên vào ô rồi nhấn Enter; cũng gõ tay hoặc quét camera được.
 * Mã đã có phiên mở ở chi nhánh này thì mở check-out (khách về) thay vì check-in.
 * Check-in qua hai bước: tra khách (và gói tháng) → modal xác nhận → mở phiên.
 */
export function CheckInPanel({
  branchId,
  branchLabel,
  onCheckOut,
}: {
  branchId: string;
  /** Vd. "[01 HCM]", hiện trên modal xác nhận. */
  branchLabel: string;
  onCheckOut: (session: SeatSession) => void;
}) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const codeId = useId();
  const [code, setCode] = useState("");
  const [seatingType, setSeatingType] = useState<SeatingType>("no_laptop");
  const [guestOpen, setGuestOpen] = useState(false);
  const [guestPhone, setGuestPhone] = useState("");
  const [guestName, setGuestName] = useState("");
  const [camera, setCamera] = useState(false);
  const [candidate, setCandidate] = useState<CheckInCandidate | null>(null);

  const refreshSessions = () => queryClient.invalidateQueries({ queryKey: ["seat-sessions", "active", branchId] });

  /** Bước 1: khách đang ngồi ở đây thì mở check-out; không thì tra khách và gói tháng để xác nhận. */
  const prepare = useMutation({
    mutationFn: async (memberCode: string) => {
      const open = await apiFetch<SeatSession[]>(
        `/branches/${branchId}/seat-sessions/active?${new URLSearchParams({ memberCode })}`,
      );
      if (open[0]) return { kind: "check-out" as const, session: open[0] };
      const { customer } = await apiFetch<CustomerLookupResponse>(
        `/customers/lookup?${new URLSearchParams({ memberCode })}`,
      );
      if (!customer) throw new ApiError(404, `Không tìm thấy khách có mã thành viên ${memberCode}.`);
      const memberships = await apiFetch<Membership[]>(`/customers/${customer.id}/memberships`);
      const candidate: CheckInCandidate = {
        kind: "member",
        customer,
        membership: memberships.find((m) => m.activeToday) ?? null,
      };
      return { kind: "confirm" as const, candidate };
    },
    onSuccess: (result) => {
      if (result.kind === "check-out") {
        setCode("");
        onCheckOut(result.session);
      } else {
        setCandidate(result.candidate);
      }
    },
    onError: (error) => {
      toast.error(error.message);
      inputRef.current?.select();
    },
  });

  /** Bước 2: nhân viên đã xác nhận trên modal. */
  const checkIn = useMutation({
    mutationFn: (payload: CheckInPayload) =>
      apiFetch<SeatSession>(`/branches/${branchId}/seat-sessions`, { method: "POST", body: payload }),
    onSuccess: async (session) => {
      toast.success(`Đã check-in ${session.customer.fullName ?? session.customer.memberCode}`, {
        description: `${SEATING_LABELS[session.seatingType]} · ${
          session.membership ? `Có gói tháng đến ${formatDay(session.membership.endsOn)}` : "Tính tiền theo giờ"
        }`,
      });
      setCandidate(null);
      setGuestOpen(false);
      setGuestPhone("");
      setGuestName("");
      setCode("");
      await refreshSessions();
      inputRef.current?.focus();
    },
    onError: async (error) => {
      toast.error(error.message);
      setCandidate(null);
      // 409: hết chỗ hoặc khách vừa được quầy khác mở phiên; tải lại danh sách cho đúng.
      if (error instanceof ApiError && error.status === 409) await refreshSessions();
      inputRef.current?.select();
    },
  });

  const busy = prepare.isPending || checkIn.isPending;

  function confirmCheckIn(chosen: SeatingType) {
    if (!candidate) return;
    setSeatingType(chosen);
    checkIn.mutate(
      candidate.kind === "member"
        ? { seatingType: chosen, memberCode: candidate.customer.memberCode }
        : { seatingType: chosen, guest: { phone: candidate.phone, fullName: candidate.fullName } },
    );
  }

  function cancelCheckIn() {
    setCandidate(null);
    inputRef.current?.select();
  }

  function submitCode(raw: string) {
    // Không khóa ô nhập khi đang gửi (để giữ con trỏ cho lần quét sau); chỉ bỏ qua lần Enter trùng.
    if (busy || candidate) return;
    const memberCode = raw.trim().toUpperCase();
    if (!memberCode) return toast.error("Quét QR hoặc gõ mã thành viên của khách.");
    if (PHONE.test(memberCode)) {
      return toast.error("Đây là số điện thoại. Khách có tài khoản: quét mã thành viên. Khách vãng lai: bấm “Khách vãng lai”.");
    }
    prepare.mutate(memberCode);
  }

  function submitGuest(event: FormEvent) {
    event.preventDefault();
    const phone = guestPhone.replace(/[\s.]/g, "");
    const fullName = guestName.trim();
    if (!phone && !fullName) return toast.error("Khách vãng lai cần số điện thoại hoặc họ tên.");
    if (phone && !PHONE.test(phone)) return toast.error("Số điện thoại không hợp lệ.");
    setCandidate({ kind: "guest", phone: phone || undefined, fullName: fullName || undefined });
  }

  return (
    <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-1 text-sm font-semibold">Hình thức ngồi mặc định (đổi được khi xác nhận)</legend>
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
        className="flex flex-col gap-1"
      >
        {/* Nhãn và gợi ý nằm ngoài hàng ô nhập + nút, để hai nút thẳng hàng với ô nhập. */}
        <label htmlFor={codeId} className="text-sm font-semibold">
          Mã thành viên
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            id={codeId}
            ref={inputRef}
            className="font-mono text-lg sm:flex-1"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="BSM-…"
            autoComplete="off"
            aria-describedby={`${codeId}-hint`}
            autoFocus
          />
          <div className="flex gap-2">
            <Button type="submit" className="flex-1 sm:flex-none" disabled={busy}>
              {prepare.isPending ? "Đang tra..." : "Check-in / Check-out"}
            </Button>
            <Button variant="outline" onClick={() => setCamera(true)} disabled={busy}>
              Camera
            </Button>
          </div>
        </div>
        <p id={`${codeId}-hint`} className="text-xs text-neutral-600">
          Máy quét tự nhấn Enter. Quét mã của khách đang ngồi để check-out.
        </p>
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
              <Button type="submit" disabled={busy}>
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

      {candidate && (
        <CheckInConfirmDialog
          candidate={candidate}
          branchLabel={branchLabel}
          initialSeatingType={seatingType}
          pending={checkIn.isPending}
          onConfirm={confirmCheckIn}
          onClose={cancelCheckIn}
        />
      )}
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
