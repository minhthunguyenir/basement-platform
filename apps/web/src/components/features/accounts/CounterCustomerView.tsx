"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError } from "@/components/ui/field";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import { toCustomerLookup, type CustomerLookup } from "@/lib/customer-lookup";
import { suggestPassword } from "@/lib/password";
import type { Customer, CustomerLookupResponse, RegisterCustomerPayload, RegisterCustomerResponse } from "@/types/accounts";
import { OneTimeCredentials } from "./OneTimeCredentials";
import { PasswordField } from "./PasswordField";

type Lookup = CustomerLookup;

/**
 * Quầy: tạo tài khoản khách (không có đăng ký công khai). Bước 1 tra số điện thoại hoặc mã thành viên;
 * bước 2 tùy kết quả: tạo mới, nâng khách vãng lai, hoặc báo đã có tài khoản.
 * Đọc `?lookup=` (useSearchParams): trang phải bọc trong <Suspense>.
 */
export function CounterCustomerView() {
  // ?lookup= (từ trang chi tiết khách vãng lai): tra sẵn số điện thoại đó.
  const initialLookup = useSearchParams().get("lookup") ?? "";
  const [input, setInput] = useState(initialLookup);
  const [lookup, setLookup] = useState<Lookup | null>(() => toCustomerLookup(initialLookup));
  const [inputError, setInputError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ result: RegisterCustomerResponse; password: string } | null>(null);

  const found = useQuery({
    queryKey: ["customers", "lookup", lookup],
    queryFn: () => apiFetch<CustomerLookupResponse>(`/customers/lookup?${new URLSearchParams(lookup!).toString()}`),
    enabled: lookup !== null,
  });

  function search(event: FormEvent) {
    event.preventDefault();
    const next = toCustomerLookup(input);
    if (!next) return setInputError("Nhập số điện thoại hoặc mã thành viên.");
    setInputError(null);
    setCreated(null);
    setLookup(next);
  }

  function reset() {
    setInput("");
    setLookup(null);
    setCreated(null);
  }

  return (
    <section className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold">
        Tạo tài khoản khách
        <InfoTooltip label="Giải thích trang" className="ml-2 -translate-y-0.5">
          Khách không tự đăng ký. Tra số điện thoại trước: khách vãng lai cùng số sẽ được nâng thành thành viên, giữ
          lịch sử và mã cũ.
        </InfoTooltip>
      </h1>

      <form onSubmit={search} className="flex flex-col gap-3 border border-hairline bg-white p-4 sm:flex-row sm:items-end sm:p-5">
        <Field label="Số điện thoại hoặc mã thành viên" className="flex-1">
          <Input
            className="font-mono"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="0901234567 hoặc BSM-…"
            inputMode="text"
            autoFocus
          />
        </Field>
        <Button type="submit" disabled={found.isFetching}>
          {found.isFetching ? "Đang tra..." : "Tra cứu"}
        </Button>
      </form>
      <FormError message={inputError} />

      {created ? (
        <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
          <h2 className="text-lg font-bold">
            {created.result.upgraded ? "Đã nâng khách vãng lai thành thành viên" : "Đã tạo tài khoản khách"}
          </h2>
          <OneTimeCredentials
            items={[
              { label: "Đăng nhập (SĐT)", value: created.result.customer.phone ?? "" },
              { label: "Mật khẩu", value: created.password, secret: true },
              { label: "Mã thành viên", value: created.result.customer.memberCode },
            ]}
            note="Khách dùng mã thành viên (QR) khi check-in. Nhắc khách đổi mật khẩu sau lần đăng nhập đầu."
          />
          <Button variant="outline" className="self-start" onClick={reset}>
            Tạo cho khách khác
          </Button>
        </div>
      ) : (
        lookup && (
          <LookupResult
            lookup={lookup}
            loading={found.isPending}
            error={found.isError ? found.error.message : null}
            customer={found.data?.customer ?? null}
            onCreated={(result, password) => setCreated({ result, password })}
          />
        )
      )}
    </section>
  );
}

function LookupResult({
  lookup,
  loading,
  error,
  customer,
  onCreated,
}: {
  lookup: Lookup;
  loading: boolean;
  error: string | null;
  customer: Customer | null;
  onCreated: (result: RegisterCustomerResponse, password: string) => void;
}) {
  if (loading) {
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
  if (error) {
    return (
      <p role="alert" className="border border-hairline bg-white p-5 text-sm text-signal">
        {error}
      </p>
    );
  }
  if (customer && !customer.isGuest) {
    return (
      <div className="flex flex-col gap-2 border border-hairline bg-white p-5">
        <h2 className="text-lg font-bold">Đã có tài khoản</h2>
        <p className="text-sm">
          {customer.fullName} · <span className="font-mono">{customer.phone ?? customer.email}</span> · mã{" "}
          <span className="font-mono font-semibold">{customer.memberCode}</span>
        </p>
        <p className="text-sm text-neutral-600">
          Không cần tạo thêm. Khách quên mật khẩu thì liên hệ chủ chuỗi để đặt lại.
        </p>
      </div>
    );
  }
  if (!customer && "memberCode" in lookup) {
    return (
      <p className="border border-hairline bg-white p-5 text-sm text-neutral-600">
        Không tìm thấy mã thành viên <span className="font-mono">{lookup.memberCode}</span>. Tạo tài khoản mới thì tra
        bằng số điện thoại.
      </p>
    );
  }
  const phone = customer?.phone ?? ("phone" in lookup ? lookup.phone : "");
  return <RegisterForm key={phone} phone={phone} guest={customer} onCreated={onCreated} />;
}

function RegisterForm({
  phone,
  guest,
  onCreated,
}: {
  phone: string;
  /** Khách vãng lai cùng số (sẽ được nâng cấp), hoặc null = tạo mới. */
  guest: Customer | null;
  onCreated: (result: RegisterCustomerResponse, password: string) => void;
}) {
  const [fullName, setFullName] = useState(guest?.fullName ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(suggestPassword);
  const [formError, setFormError] = useState<string | null>(null);

  const register = useMutation({
    mutationFn: (payload: RegisterCustomerPayload) =>
      apiFetch<RegisterCustomerResponse>("/customers", { method: "POST", body: payload }),
    onSuccess: (result, payload) => onCreated(result, payload.password),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!fullName.trim()) return setFormError("Nhập họ tên khách.");
    if (password.length < 8) return setFormError("Mật khẩu tối thiểu 8 ký tự.");
    setFormError(null);
    register.mutate({ fullName: fullName.trim(), phone, email: email.trim() || undefined, password });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold">{guest ? "Nâng khách vãng lai thành thành viên" : "Chưa có tài khoản: tạo mới"}</h2>
        {guest && (
          <p className="text-sm text-neutral-600">
            Khách vãng lai mã <span className="font-mono font-semibold">{guest.memberCode}</span> sẽ thành tài khoản, giữ
            nguyên mã và lịch sử ngồi.
          </p>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Số điện thoại (dùng để đăng nhập)">
          <Input className="font-mono" value={phone} disabled readOnly />
        </Field>
        <Field label="Họ tên" required>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Email" hint="Không bắt buộc. Đăng nhập được bằng email hoặc SĐT.">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} />
        </Field>
        <PasswordField value={password} onChange={setPassword} />
      </div>
      <FormError message={formError ?? (register.isError ? register.error.message : null)} />
      <Button type="submit" className="self-start" disabled={register.isPending}>
        {register.isPending ? "Đang tạo..." : guest ? "Nâng cấp tài khoản" : "Tạo tài khoản"}
      </Button>
    </form>
  );
}
