import { apiFetch } from "@/lib/api-client";
import { toCustomerLookup } from "@/lib/customer-lookup";
import type { CustomerLookupResponse } from "@/types/accounts";
import type {
  CreateOrderPayload,
  CreateProductPayload,
  PayOrderMethod,
  PayOrderResult,
  PosOrder,
  PosOrderList,
  PosOrderStatus,
  PosProduct,
  ProductCategory,
  UpdateProductPayload,
} from "@/types/pos";
import type { SeatSession } from "@/types/seat-sessions";

export function fetchPosProducts(params: {
  branchId: string;
  search?: string;
  category?: ProductCategory;
  isAvailable?: boolean;
}): Promise<PosProduct[]> {
  const qs = new URLSearchParams({ branchId: params.branchId });
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.category) qs.set("category", params.category);
  if (params.isAvailable !== undefined) qs.set("isAvailable", String(params.isAvailable));
  return apiFetch<PosProduct[]>(`/pos/products?${qs.toString()}`);
}

export function createPosProduct(payload: CreateProductPayload): Promise<PosProduct> {
  return apiFetch<PosProduct>("/pos/products", { method: "POST", body: payload });
}

export function updatePosProduct(id: string, payload: UpdateProductPayload): Promise<PosProduct> {
  return apiFetch<PosProduct>(`/pos/products/${id}`, { method: "PATCH", body: payload });
}

export function fetchPosOrders(params: {
  branchId: string;
  status?: PosOrderStatus;
  date?: string;
  page?: number;
  limit?: number;
}): Promise<PosOrderList> {
  const qs = new URLSearchParams({ branchId: params.branchId });
  if (params.status) qs.set("status", params.status);
  if (params.date) qs.set("date", params.date);
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  return apiFetch<PosOrderList>(`/pos/orders?${qs.toString()}`);
}

export function fetchPosOrder(id: string): Promise<PosOrder> {
  return apiFetch<PosOrder>(`/pos/orders/${id}`);
}

export function createPosOrder(payload: CreateOrderPayload): Promise<PosOrder> {
  return apiFetch<PosOrder>("/pos/orders", { method: "POST", body: payload });
}

export function cancelPosOrder(id: string, reason?: string): Promise<PosOrder> {
  return apiFetch<PosOrder>(`/pos/orders/${id}/cancel`, {
    method: "POST",
    body: reason?.trim() ? { reason: reason.trim() } : {},
  });
}

export function payPosOrder(id: string, method: PayOrderMethod): Promise<PayOrderResult> {
  return apiFetch<PayOrderResult>(`/pos/orders/${id}/pay`, {
    method: "POST",
    body: { method },
  });
}

export function confirmPosOrderVietQr(id: string): Promise<PosOrder> {
  return apiFetch<PosOrder>(`/pos/orders/${id}/confirm-vietqr`, { method: "POST" });
}

export function fetchActiveSeatSessions(branchId: string): Promise<SeatSession[]> {
  return apiFetch<SeatSession[]>(`/branches/${branchId}/seat-sessions/active`);
}

export function lookupPosCustomer(raw: string): Promise<CustomerLookupResponse> {
  const lookup = toCustomerLookup(raw);
  if (!lookup) {
    return Promise.resolve({ customer: null });
  }
  const qs = new URLSearchParams(lookup);
  return apiFetch<CustomerLookupResponse>(`/customers/lookup?${qs.toString()}`);
}
