"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/field";
import { apiFetch } from "@/lib/api-client";
import type { Customer } from "@/types/accounts";
import type { MembershipPlan, MembershipVietQrQuote } from "@/types/pricing";
import { VietQrPanel } from "../billing/VietQrPanel";

/**
 * Bán gói bằng chuyển khoản: hiện mã VietQR trước (API cấp sẵn mã hóa đơn, chưa ghi gì), khách chuyển xong và
 * nhân viên thấy tiền về thì bấm bán; hóa đơn mang đúng mã có trong nội dung chuyển khoản. Đóng modal = không bán.
 */
export function MembershipVietQrDialog({
  branch,
  customer,
  plan,
  pending,
  error,
  onSell,
  onClose,
}: {
  branch: { id: string; code: string };
  customer: Customer;
  plan: MembershipPlan;
  pending: boolean;
  error: string | null;
  onSell: (invoiceCode: string) => void;
  onClose: () => void;
}) {
  const quote = useQuery({
    queryKey: ["membership-vietqr", branch.id, customer.id, plan.id],
    queryFn: () =>
      apiFetch<MembershipVietQrQuote>(`/branches/${branch.id}/memberships/vietqr`, {
        method: "POST",
        body: { customerId: customer.id, planId: plan.id },
      }),
    // Mỗi lần mở modal cấp một mã mới; không dùng lại mã của lần trước.
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });

  return (
    <Dialog
      title={`Chuyển khoản ${plan.name}: ${customer.fullName ?? customer.memberCode}`}
      meta={quote.data?.invoiceCode ?? `[${branch.code}]`}
      onClose={onClose}
      className="max-w-2xl"
    >
      {quote.data ? (
        <VietQrPanel vietqr={quote.data.vietqr} />
      ) : quote.isError ? (
        <FormError message={quote.error.message} />
      ) : (
        <p role="status" className="text-sm text-neutral-600">
          Đang tạo mã VietQR...
        </p>
      )}
      <FormError message={error} />
      <div className="flex flex-wrap justify-end gap-3 border-t border-hairline pt-4">
        <Button variant="outline" onClick={onClose} disabled={pending}>
          Hủy
        </Button>
        <Button onClick={() => quote.data && onSell(quote.data.invoiceCode)} disabled={pending || !quote.data}>
          {pending ? "Đang lưu..." : "Đã nhận đủ tiền, bán gói"}
        </Button>
      </div>
    </Dialog>
  );
}
