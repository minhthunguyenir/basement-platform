"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { lookupPosCustomer } from "@/lib/pos-api";
import { cn } from "@/lib/utils";
import type { Customer } from "@/types/accounts";
import type { CartItem, PayOrderMethod } from "@/types/pos";
import type { SeatSession } from "@/types/seat-sessions";
import { formatTime } from "../billing/format";
import { formatVnd } from "../branches/format";

export type CustomerMode = "walk_in" | "session" | "customer";

const PHONE_PATTERN = /^\+?[0-9]{8,15}$/;

interface CartCheckoutPanelProps {
  cart: CartItem[];
  onChangeQuantity: (productId: string, delta: number) => void;
  onChangeNote: (productId: string, note: string) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  activeSessions: SeatSession[];
  sessionsLoading: boolean;
  customerMode: CustomerMode;
  onCustomerModeChange: (mode: CustomerMode) => void;
  selectedSessionId: string;
  onSelectedSessionIdChange: (id: string) => void;
  selectedCustomer: Customer | null;
  onSelectedCustomerChange: (customer: Customer | null) => void;
  paymentMethod: PayOrderMethod;
  onPaymentMethodChange: (method: PayOrderMethod) => void;
  isSubmitting: boolean;
  submitError: string | null;
  onSubmit: () => void;
}

export function CartCheckoutPanel({
  cart,
  onChangeQuantity,
  onChangeNote,
  onRemoveItem,
  onClearCart,
  activeSessions,
  sessionsLoading,
  customerMode,
  onCustomerModeChange,
  selectedSessionId,
  onSelectedSessionIdChange,
  selectedCustomer,
  onSelectedCustomerChange,
  paymentMethod,
  onPaymentMethodChange,
  isSubmitting,
  submitError,
  onSubmit,
}: CartCheckoutPanelProps) {
  const [lookupInput, setLookupInput] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalAmount = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  async function handleLookupCustomer() {
    const normalized = lookupInput.trim().replace(/[\s.]/g, "");
    if (!normalized) {
      onSelectedCustomerChange(null);
      setLookupError("Vui lòng nhập số điện thoại khách hàng.");
      return;
    }
    if (!PHONE_PATTERN.test(normalized)) {
      onSelectedCustomerChange(null);
      setLookupError("Số điện thoại không hợp lệ. Vui lòng nhập 8–15 chữ số.");
      return;
    }
    setLookupLoading(true);
    setLookupError(null);
    try {
      const res = await lookupPosCustomer(normalized);
      if (!res.customer) {
        onSelectedCustomerChange(null);
        setLookupError("Không tìm thấy khách hàng với số điện thoại này.");
      } else {
        onSelectedCustomerChange(res.customer);
      }
    } catch (error) {
      onSelectedCustomerChange(null);
      setLookupError(error instanceof Error ? error.message : "Lỗi tra cứu khách hàng.");
    } finally {
      setLookupLoading(false);
    }
  }

  return (
    <aside className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5 lg:sticky lg:top-6">
      <div className="flex items-center justify-between gap-2 border-b border-hairline pb-3">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-xs text-neutral-600">/ 02</span>
          <h2 className="text-base font-bold text-ink">Giỏ hàng & Thanh toán</h2>
        </div>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            className="text-xs font-semibold text-neutral-600 underline-offset-2 hover:text-signal hover:underline"
          >
            Xóa hết
          </button>
        )}
      </div>

      {/* Chọn đối tượng khách / phiên ngồi */}
      <div className="flex flex-col gap-2.5 border border-hairline bg-blueprint p-3">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
          Gắn khách hàng / phiên ngồi
        </span>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { value: "walk_in", label: "Khách lẻ" },
              { value: "session", label: `Phiên mở (${activeSessions.length})` },
              { value: "customer", label: "Tra khách" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.value}
              type="button"
              onClick={() => onCustomerModeChange(mode.value)}
              className={cn(
                "rounded-[4px] border px-2 py-1.5 text-xs font-semibold transition-colors",
                customerMode === mode.value
                  ? "border-ink bg-ink text-white"
                  : "border-hairline bg-white text-neutral-600 hover:text-ink",
              )}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {customerMode === "session" && (
          <div className="flex flex-col gap-1.5">
            {sessionsLoading ? (
              <p className="font-mono text-xs text-neutral-600">Đang tải phiên ngồi...</p>
            ) : activeSessions.length === 0 ? (
              <p className="text-xs text-neutral-600">Hiện không có phiên ngồi nào đang mở tại chi nhánh.</p>
            ) : (
              <select
                value={selectedSessionId}
                onChange={(e) => onSelectedSessionIdChange(e.target.value)}
                aria-label="Chọn phiên ngồi đang mở"
                className="h-10 w-full rounded-[4px] border border-hairline bg-white px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-signal"
              >
                <option value="">-- Chọn phiên ngồi đang mở --</option>
                {activeSessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.customer.fullName ?? session.customer.memberCode} ({session.customer.memberCode}) · vào{" "}
                    {formatTime(session.startedAt)}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {customerMode === "customer" && (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <Input
                type="tel"
                inputMode="tel"
                value={lookupInput}
                onChange={(e) => {
                  setLookupInput(e.target.value);
                  if (lookupError) setLookupError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleLookupCustomer();
                  }
                }}
                placeholder="Nhập SĐT khách hàng..."
                aria-label="Số điện thoại khách hàng"
                className="h-9 text-xs"
              />
              <Button
                variant="outline"
                disabled={lookupLoading}
                onClick={() => void handleLookupCustomer()}
                className="h-9 shrink-0 px-3 text-xs"
              >
                {lookupLoading ? "Đang tìm..." : "Tra cứu"}
              </Button>
            </div>
            {lookupError && <p className="text-xs text-signal">{lookupError}</p>}
            {selectedCustomer && (
              <div className="flex items-center justify-between gap-2 rounded-[4px] border border-available bg-white px-3 py-2 text-xs">
                <div className="flex flex-col">
                  <span className="font-semibold text-ink">
                    {selectedCustomer.fullName ?? "Khách hàng"}
                  </span>
                  {selectedCustomer.phone && (
                    <span className="font-mono text-neutral-600">{selectedCustomer.phone}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectedCustomerChange(null)}
                  className="text-xs font-semibold text-neutral-600 hover:text-signal"
                >
                  Bỏ chọn
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Danh sách món trong giỏ */}
      <div className="flex flex-col gap-2.5">
        {cart.length === 0 ? (
          <div className="border border-dashed border-hairline bg-blueprint p-6 text-center text-xs text-neutral-600">
            Chưa có món nào trong giỏ. Chọn sản phẩm ở cột bên trái để thêm.
          </div>
        ) : (
          <ul className="flex max-h-80 flex-col gap-2.5 overflow-y-auto pr-1">
            {cart.map((item) => (
              <li
                key={item.product.id}
                className="flex flex-col gap-2 rounded-[4px] border border-hairline bg-blueprint/60 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">{item.product.name}</p>
                    <p className="font-mono text-xs text-neutral-600">
                      {formatVnd(item.product.price)} × {item.quantity}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-ink">
                      {formatVnd(item.product.price * item.quantity)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.product.id)}
                      aria-label={`Xóa ${item.product.name}`}
                      className="rounded-full px-1.5 py-0.5 text-xs font-semibold text-neutral-600 hover:bg-concrete hover:text-signal"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={item.note}
                    onChange={(e) => onChangeNote(item.product.id, e.target.value)}
                    placeholder="Ghi chú món (ít đá, ít đường...)"
                    className="h-8 flex-1 rounded-[4px] border border-hairline bg-white px-2.5 text-xs text-ink placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-signal"
                  />
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onChangeQuantity(item.product.id, -1)}
                      aria-label="Giảm số lượng"
                      className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-hairline bg-white font-mono text-sm font-bold text-ink hover:bg-concrete"
                    >
                      −
                    </button>
                    <span className="w-7 text-center font-mono text-xs font-semibold text-ink">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => onChangeQuantity(item.product.id, 1)}
                      aria-label="Tăng số lượng"
                      className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-hairline bg-white font-mono text-sm font-bold text-ink hover:bg-concrete"
                    >
                      +
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Phương thức thanh toán */}
      <div className="flex flex-col gap-2 border-t border-hairline pt-3">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
          Phương thức thanh toán
        </span>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { value: "cash", label: "Tiền mặt", tag: "CASH" },
              { value: "vietqr", label: "VietQR", tag: "QR" },
            ] as const
          ).map((method) => {
            const active = paymentMethod === method.value;
            return (
              <button
                key={method.value}
                type="button"
                onClick={() => onPaymentMethodChange(method.value)}
                className={cn(
                  "flex items-center justify-between rounded-[4px] border px-3 py-2.5 text-sm font-semibold transition-colors",
                  active
                    ? "border-signal bg-signal/5 text-ink"
                    : "border-hairline bg-white text-neutral-600 hover:bg-concrete hover:text-ink",
                )}
              >
                <span>{method.label}</span>
                <Badge variant={active ? "signal" : "neutral"} className="font-mono text-[10px]">
                  {method.tag}
                </Badge>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tổng kết & Nút tạo đơn */}
      <div className="flex flex-col gap-3 border-t border-hairline pt-3">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-neutral-600">
            Tổng cộng (<span className="font-mono font-semibold text-ink">{totalItems}</span> món)
          </span>
          <span className="font-mono text-xl font-bold text-ink">{formatVnd(totalAmount)}</span>
        </div>

        {submitError && (
          <p role="alert" className="rounded-[4px] border border-signal bg-blueprint p-3 text-xs text-signal">
            {submitError}
          </p>
        )}

        <Button
          disabled={
            cart.length === 0 ||
            isSubmitting ||
            (customerMode === "session" && !selectedSessionId) ||
            (customerMode === "customer" && !selectedCustomer)
          }
          onClick={onSubmit}
          className="w-full"
        >
          {isSubmitting
            ? "Đang xử lý..."
            : paymentMethod === "cash"
              ? `Thu tiền mặt · ${formatVnd(totalAmount)}`
              : `Tạo mã VietQR · ${formatVnd(totalAmount)}`}
        </Button>
      </div>
    </aside>
  );
}
