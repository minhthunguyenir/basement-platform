"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { CustomerSummary } from "@/types/accounts";
import { formatDate } from "../billing/format";
import { formatDay } from "../pricing/format";
import { customerName } from "./format";

function TypeBadge({ customer }: { customer: CustomerSummary }) {
  if (customer.lockedAt) return <Badge variant="signal">Đã khóa</Badge>;
  return customer.isGuest ? <Badge>Vãng lai</Badge> : <Badge variant="ink">Thành viên</Badge>;
}

function MembershipCell({ customer }: { customer: CustomerSummary }) {
  if (!customer.activeMembership) return <span className="text-xs text-neutral-600">Không có</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap">
      <span className="size-2 rounded-full bg-available" aria-hidden />
      đến <span className="font-mono">{formatDay(customer.activeMembership.endsOn)}</span>
    </span>
  );
}

function LastVisit({ customer }: { customer: CustomerSummary }) {
  return customer.lastVisitAt ? (
    <span className="font-mono text-xs">{formatDate(customer.lastVisitAt)}</span>
  ) : (
    <span className="text-xs text-neutral-600">Chưa ghé</span>
  );
}

function Contact({ customer }: { customer: CustomerSummary }) {
  if (!customer.phone && !customer.email) return <span className="text-xs text-neutral-600">Chưa có</span>;
  return (
    <div className="flex flex-col text-sm">
      {customer.phone && <span className="font-mono">{customer.phone}</span>}
      {customer.email && <span className="break-all text-neutral-600">{customer.email}</span>}
    </div>
  );
}

function NameLink({ customer }: { customer: CustomerSummary }) {
  return (
    <Link
      href={`/customers/${customer.id}`}
      className="flex min-w-0 flex-col rounded-[4px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
    >
      <span className="font-semibold">{customerName(customer)}</span>
      <span className="font-mono text-xs text-neutral-600">{customer.memberCode}</span>
    </Link>
  );
}

/**
 * Bảng khách trên màn hình rộng (≥ xl, vì sidebar chiếm 256px), thẻ xếp dọc khi hẹp hơn.
 * Bấm tên khách để mở trang chi tiết.
 */
export function CustomerList({ customers }: { customers: CustomerSummary[] }) {
  return (
    <>
      <table className="hidden w-full border-collapse border border-hairline bg-white text-left xl:table">
        <thead className="bg-concrete font-mono text-xs text-neutral-600">
          <tr>
            <th className="p-3 font-normal">Họ tên / Mã</th>
            <th className="p-3 font-normal">Liên hệ</th>
            <th className="p-3 font-normal">Loại</th>
            <th className="p-3 font-normal">Gói tháng</th>
            <th className="p-3 font-normal">Lần ghé gần nhất</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => (
            <tr key={customer.id} className="border-t border-hairline align-top hover:bg-blueprint">
              <td className="p-3">
                <NameLink customer={customer} />
              </td>
              <td className="p-3">
                <Contact customer={customer} />
              </td>
              <td className="p-3">
                <TypeBadge customer={customer} />
              </td>
              <td className="p-3">
                <MembershipCell customer={customer} />
              </td>
              <td className="p-3">
                <LastVisit customer={customer} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="flex flex-col gap-3 xl:hidden">
        {customers.map((customer) => (
          <li key={customer.id} className="flex flex-col gap-3 border border-hairline bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <NameLink customer={customer} />
              <TypeBadge customer={customer} />
            </div>
            <Contact customer={customer} />
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-neutral-600">
              <span className="inline-flex items-center gap-1.5">
                Gói: <MembershipCell customer={customer} />
              </span>
              <span className="inline-flex items-center gap-1.5">
                Ghé gần nhất: <LastVisit customer={customer} />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
