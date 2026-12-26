"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { BranchFolderTabs, useSelectedBranchCode } from "@/components/layout/BranchFolderTabs";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, FormError } from "@/components/ui/field";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { toCustomerLookup, type CustomerLookup } from "@/lib/customer-lookup";
import { hasRoleAt, STAFF_ROLES } from "@/lib/roles";
import { cn } from "@/lib/utils";
import type { Customer, CustomerLookupResponse } from "@/types/accounts";
import type { CurrentUser } from "@/types/auth";
import type { PaymentMethod } from "@/types/billing";
import type { Membership, MembershipPlan, SellMembershipPayload, SellMembershipResponse } from "@/types/pricing";
import { PAYMENT_METHOD_LABELS } from "../billing/format";
import { useActiveBranches } from "../branches/useActiveBranches";
import { formatVnd } from "../branches/format";
import { addDays, formatDay, vnToday } from "../pricing/format";
import { MembershipList } from "./MembershipList";
import { MembershipVietQrDialog } from "./MembershipVietQrDialog";

const METHOD_LABELS = PAYMENT_METHOD_LABELS;

/**
 * Quầy: bán gói tháng một bước. Tra khách → chọn gói và cách thu → xác nhận đã thu đủ tiền → gói có hiệu lực từ
 * hôm nay. Chuyển khoản: hiện mã VietQR trước, nhân viên thấy tiền về mới bấm bán. Hóa đơn ghi ở chi nhánh đang chọn. Khách vãng lai phải tạo tài khoản trước; khách còn gói thì không bán.
 * Dùng useSearchParams (qua BranchFolderTabs, và `?lookup=` để tra sẵn khách): trang phải bọc trong <Suspense>.
 */
export function MembershipSaleView({ user }: { user: CurrentUser }) {
  const selectedCode = useSelectedBranchCode();
  // ?lookup= (từ trang chi tiết khách): tra sẵn khách đó.
  const initialLookup = useSearchParams().get("lookup") ?? "";
  const [input, setInput] = useState(initialLookup);
  const [lookup, setLookup] = useState<CustomerLookup | null>(() => toCustomerLookup(initialLookup));
  const [inputError, setInputError] = useState<string | null>(null);
  const [sold, setSold] = useState<SellMembershipResponse | null>(null);

  const branches = useActiveBranches();
  const workplaces = (branches.data ?? []).filter((b) => hasRoleAt(user, STAFF_ROLES, b.id));
  const branch = workplaces.find((b) => b.code === selectedCode) ?? workplaces[0];

  const found = useQuery({
    queryKey: ["customers", "lookup", lookup],
    queryFn: () => apiFetch<CustomerLookupResponse>(`/customers/lookup?${new URLSearchParams(lookup!).toString()}`),
    enabled: lookup !== null,
  });

  function search(event: FormEvent) {
    event.preventDefault();
    const next = toCustomerLookup(input);
    if (!next) return setInputError("Quét QR hoặc nhập số điện thoại / mã thành viên của khách.");
    setInputError(null);
    setSold(null);
    setLookup(next);
  }

  function reset() {
    setInput("");
    setLookup(null);
    setSold(null);
  }

  return (
    <section className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold">
        Bán gói tháng
        <InfoTooltip label="Giải thích trang" className="ml-2 -translate-y-0.5">
          Gói có hiệu lực từ hôm nay, dùng ở mọi chi nhánh, cho cả chỗ có và không laptop. Chỉ bấm bán sau khi đã thu đủ
          tiền. Khách đang ngồi thì phiên hiện tại vẫn tính tiền; gói áp dụng từ lần check-in sau.
        </InfoTooltip>
      </h1>

      {branches.data && workplaces.length === 0 ? (
        <p className="border border-hairline bg-white p-5 text-sm text-neutral-600">
          Bạn chưa có vai trò ở chi nhánh nào đang hoạt động.
        </p>
      ) : (
        <div className="flex flex-col">
          <BranchFolderTabs
            branches={workplaces.map((b) => ({ code: b.code, name: b.name }))}
            fallbackCode={branch?.code}
          />
          <form
            onSubmit={search}
            className="flex flex-col gap-3 border border-hairline bg-white p-4 sm:flex-row sm:items-end sm:p-5"
          >
            <Field label="Mã thành viên (quét QR) hoặc số điện thoại" className="flex-1">
              <Input
                className="font-mono"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="BSM-… hoặc 0901234567"
                autoFocus
              />
            </Field>
            <Button type="submit" disabled={found.isFetching}>
              {found.isFetching ? "Đang tra..." : "Tra cứu"}
            </Button>
          </form>
        </div>
      )}
      <FormError message={inputError} />

      {sold ? (
        <Receipt sold={sold} onNext={reset} />
      ) : (
        lookup &&
        branch && (
          <LookupResult
            loading={found.isPending}
            error={found.isError ? found.error.message : null}
            customer={found.data?.customer ?? null}
            branch={branch}
            onSold={setSold}
          />
        )
      )}
    </section>
  );
}

function LookupResult({
  loading,
  error,
  customer,
  branch,
  onSold,
}: {
  loading: boolean;
  error: string | null;
  customer: Customer | null;
  branch: { id: string; code: string; name: string };
  onSold: (result: SellMembershipResponse) => void;
}) {
  if (loading) return <LoadingBox />;
  if (error) {
    return (
      <p role="alert" className="border border-hairline bg-white p-5 text-sm text-signal">
        {error}
      </p>
    );
  }
  if (!customer) {
    return (
      <p className="border border-hairline bg-white p-5 text-sm text-neutral-600">
        Không tìm thấy khách. Khách mới cần{" "}
        <Link href="/counter/customers" className="font-semibold text-ink underline">
          tạo tài khoản
        </Link>{" "}
        trước khi mua gói.
      </p>
    );
  }
  if (customer.isGuest) {
    return (
      <div className="flex flex-col gap-2 border border-hairline bg-white p-5">
        <CustomerLine customer={customer} />
        <p className="text-sm text-signal">Khách vãng lai không mua được gói.</p>
        <p className="text-sm text-neutral-600">
          <Link href="/counter/customers" className="font-semibold text-ink underline">
            Nâng thành tài khoản khách
          </Link>{" "}
          (giữ nguyên mã thành viên) rồi quay lại bán gói.
        </p>
      </div>
    );
  }
  return <SaleForm key={customer.id} customer={customer} branch={branch} onSold={onSold} />;
}

function SaleForm({
  customer,
  branch,
  onSold,
}: {
  customer: Customer;
  branch: { id: string; code: string; name: string };
  onSold: (result: SellMembershipResponse) => void;
}) {
  const queryClient = useQueryClient();
  const [planId, setPlanId] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [confirming, setConfirming] = useState(false);

  const memberships = useQuery({
    queryKey: ["memberships", "customer", customer.id],
    queryFn: () => apiFetch<Membership[]>(`/customers/${customer.id}/memberships`),
  });
  const plans = useQuery({
    queryKey: ["membership-plans"],
    queryFn: () => apiFetch<MembershipPlan[]>("/membership-plans"),
  });

  const sell = useMutation({
    mutationFn: (payload: SellMembershipPayload) =>
      apiFetch<SellMembershipResponse>(`/branches/${branch.id}/memberships`, { method: "POST", body: payload }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["memberships"] });
      onSold(result);
    },
  });

  if (!memberships.data || !plans.data) {
    const failed = memberships.error ?? plans.error;
    return failed ? (
      <p role="alert" className="border border-hairline bg-white p-5 text-sm text-signal">
        {failed.message}
      </p>
    ) : (
      <LoadingBox />
    );
  }

  const current = memberships.data.find((m) => m.activeToday);
  const plan = plans.data.find((p) => p.id === planId) ?? plans.data[0];
  const endsOn = plan ? addDays(vnToday(), plan.durationDays - 1) : null;

  return (
    <div className="flex flex-col gap-5 border border-hairline bg-white p-4 sm:p-5">
      <CustomerLine customer={customer} />

      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">1. Gói của khách</h2>
        <MembershipList memberships={memberships.data} emptyText="Khách chưa mua gói nào." />
      </div>

      {current ? (
        <p className="border-t border-hairline pt-4 text-sm">
          Khách đang có gói đến hết ngày <span className="font-mono font-semibold">{formatDay(current.endsOn)}</span>.
          Chỉ bán gói mới khi gói này đã hết hạn.
        </p>
      ) : plans.data.length === 0 ? (
        <p className="border-t border-hairline pt-4 text-sm text-neutral-600">Hiện không có gói nào đang bán.</p>
      ) : (
        <div className="flex flex-col gap-4 border-t border-hairline pt-4">
          <h2 className="text-lg font-bold">2. Bán gói mới</h2>
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-1 text-sm font-semibold">Gói</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {plans.data.map((p) => (
                <Choice key={p.id} active={p.id === plan?.id} onClick={() => setPlanId(p.id)}>
                  <span className="font-semibold">{p.name}</span>
                  <span className="font-mono text-sm">
                    {formatVnd(p.price)} · {p.durationDays} ngày
                  </span>
                </Choice>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-1 text-sm font-semibold">Cách thu tiền</legend>
            <div className="grid grid-cols-2 gap-2 sm:max-w-md">
              {(Object.keys(METHOD_LABELS) as PaymentMethod[]).map((m) => (
                <Choice key={m} active={m === method} onClick={() => setMethod(m)}>
                  <span className="font-semibold">{METHOD_LABELS[m]}</span>
                </Choice>
              ))}
            </div>
          </fieldset>
          {plan && endsOn && (
            <p className="text-sm">
              Hiệu lực <span className="font-mono">{formatDay(vnToday())}</span> –{" "}
              <span className="font-mono">{formatDay(endsOn)}</span> (hết ngày cuối).
            </p>
          )}
          <Button className="self-start" onClick={() => setConfirming(true)} disabled={!plan}>
            {method === "bank_transfer"
              ? `Tạo mã VietQR ${plan ? formatVnd(plan.price) : ""}`
              : `Đã thu ${plan ? formatVnd(plan.price) : ""} · Bán gói`}
          </Button>
        </div>
      )}

      {confirming && plan && method === "bank_transfer" && (
        <MembershipVietQrDialog
          branch={branch}
          customer={customer}
          plan={plan}
          pending={sell.isPending}
          error={sell.isError ? sell.error.message : null}
          onSell={(invoiceCode) => sell.mutate({ customerId: customer.id, planId: plan.id, method, invoiceCode })}
          onClose={() => {
            sell.reset();
            setConfirming(false);
          }}
        />
      )}
      {confirming && plan && method === "cash" && (
        <ConfirmDialog
          title={`Bán ${plan.name} cho ${customer.fullName ?? customer.memberCode}?`}
          message={`Xác nhận đã thu đủ ${formatVnd(plan.price)} bằng ${METHOD_LABELS[method].toLowerCase()}. Hóa đơn ghi tại [${branch.code}] ${branch.name}. Sau khi bán không hủy được trên hệ thống.`}
          confirmLabel="Đã thu tiền, bán gói"
          pending={sell.isPending}
          error={sell.isError ? sell.error.message : null}
          onConfirm={() => sell.mutate({ customerId: customer.id, planId: plan.id, method })}
          onClose={() => {
            sell.reset();
            setConfirming(false);
          }}
        />
      )}
    </div>
  );
}

function Receipt({ sold, onNext }: { sold: SellMembershipResponse; onNext: () => void }) {
  const { membership, invoice } = sold;
  const payment = invoice.payments[0];
  return (
    <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
      <h2 className="text-lg font-bold">Đã bán {membership.planName}</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-neutral-600">Khách</dt>
        <dd>
          {invoice.customer?.fullName}{" "}
          <span className="font-mono text-neutral-600">{invoice.customer?.memberCode}</span>
        </dd>
        <dt className="text-neutral-600">Hiệu lực</dt>
        <dd className="font-mono">
          {formatDay(membership.startsOn)} – {formatDay(membership.endsOn)}
        </dd>
        <dt className="text-neutral-600">Hóa đơn</dt>
        <dd className="font-mono font-semibold">{invoice.code}</dd>
        <dt className="text-neutral-600">Đã thu</dt>
        <dd className="font-mono">
          {formatVnd(invoice.totalAmount)}
          {payment && <span className="font-sans text-neutral-600"> · {METHOD_LABELS[payment.method]}</span>}
        </dd>
        {payment?.transferReference && (
          <>
            <dt className="text-neutral-600">Nội dung CK</dt>
            <dd className="font-mono">{payment.transferReference}</dd>
          </>
        )}
      </dl>
      <Button variant="outline" className="self-start" onClick={onNext}>
        Bán cho khách khác
      </Button>
    </div>
  );
}

function CustomerLine({ customer }: { customer: Customer }) {
  return (
    <p className="text-sm">
      <span className="font-semibold">{customer.fullName ?? "Khách"}</span>
      {customer.phone && <span className="font-mono"> · {customer.phone}</span>} · mã{" "}
      <span className="font-mono font-semibold">{customer.memberCode}</span>
    </p>
  );
}

/** Ô chọn (gói, cách thu tiền): viền cam khi đang chọn. */
function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex flex-col items-start gap-1 rounded-[4px] border bg-white px-4 py-3 text-left transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
        active ? "border-signal ring-1 ring-signal" : "border-hairline hover:bg-concrete",
      )}
    >
      {children}
    </button>
  );
}

function LoadingBox() {
  return (
    <div className="flex flex-col gap-3 border border-hairline bg-white p-5">
      <Skeleton className="h-6 w-64" />
      <Skeleton className="h-32 w-full" />
      <p role="status" className="text-sm text-neutral-600">
        Đang kết nối máy chủ Basement...
      </p>
    </div>
  );
}
