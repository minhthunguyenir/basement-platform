"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { BranchFolderTabs, useSelectedBranchCode } from "@/components/layout/BranchFolderTabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api-client";
import {
  cancelPosOrder,
  createPosOrder,
  fetchActiveSeatSessions,
  fetchPosOrders,
  fetchPosProducts,
  payPosOrder,
} from "@/lib/pos-api";
import { hasRoleAt, MANAGER_ROLES, STAFF_ROLES } from "@/lib/roles";
import { cn } from "@/lib/utils";
import type { Customer } from "@/types/accounts";
import type { CurrentUser } from "@/types/auth";
import type {
  CartItem,
  PayOrderMethod,
  PosOrder,
  PosOrderStatus,
  PosProduct,
  ProductCategory,
  VietQrPayload,
} from "@/types/pos";
import { useActiveBranches } from "../branches/useActiveBranches";
import { CartCheckoutPanel, type CustomerMode } from "./CartCheckoutPanel";
import { OrderDetailDialog } from "./OrderDetailDialog";
import { ProductCatalogPanel } from "./ProductCatalogPanel";
import { ProductFormDialog } from "./ProductFormDialog";
import { ShiftOrdersPanel } from "./ShiftOrdersPanel";
import { VietQrPaymentDialog } from "./VietQrPaymentDialog";

type PosMainTab = "pos" | "orders";

export function PosView({ user }: { user: CurrentUser }) {
  const selectedCode = useSelectedBranchCode();
  const branches = useActiveBranches();

  const allBranches = branches.data ?? [];
  const workplaces = allBranches.filter((b) => hasRoleAt(user, STAFF_ROLES, b.id));
  const branch = allBranches.find((b) => b.code === selectedCode) ?? workplaces[0] ?? allBranches[0];
  const branchIndex = branch ? workplaces.findIndex((b) => b.id === branch.id) : -1;
  const branchLabel = branch
    ? `[${String(Math.max(1, branchIndex + 1)).padStart(2, "0")} ${branch.code}] ${branch.name}`
    : "";

  return (
    <section className="flex flex-col gap-5">
      {branches.isError ? (
        <p role="alert" className="border border-signal bg-white p-5 text-sm text-signal">
          {branches.error.message}
        </p>
      ) : !branches.data ? (
        <div className="flex flex-col gap-2">
          <p className="font-mono text-xs text-neutral-600">Đang kết nối máy chủ Basement...</p>
          <Skeleton className="h-96 w-full" />
        </div>
      ) : !branch ? (
        <p className="border border-hairline bg-white p-5 text-sm text-neutral-600">
          Bạn chưa có vai trò ở chi nhánh nào đang hoạt động.
        </p>
      ) : (
        <PosBranchWorkspace
          key={branch.id}
          user={user}
          branchId={branch.id}
          branchCode={branch.code}
          branchLabel={branchLabel}
          branchTabs={(workplaces.length > 0 ? workplaces : allBranches).map((b) => ({ code: b.code, name: b.name }))}
        />
      )}
    </section>
  );
}

interface PosBranchWorkspaceProps {
  user: CurrentUser;
  branchId: string;
  branchCode: string;
  branchLabel: string;
  branchTabs: { code: string; name: string }[];
}

/**
 * Khu vực làm việc POS gắn với một chi nhánh cụ thể. Được gắn `key={branch.id}` từ PosView
 * nên khi đổi tab chi nhánh, toàn bộ giỏ hàng và ngữ cảnh khách tự động reset sạch sẽ.
 */
function PosBranchWorkspace({ user, branchId, branchCode, branchLabel, branchTabs }: PosBranchWorkspaceProps) {
  const queryClient = useQueryClient();
  const isManager = hasRoleAt(user, MANAGER_ROLES, branchId);

  // UI state
  const [activeTab, setActiveTab] = useState<PosMainTab>("pos");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<ProductCategory | "all">("all");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerMode, setCustomerMode] = useState<CustomerMode>("walk_in");
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PayOrderMethod>("cash");
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Tab 2 filters
  const [orderStatusFilter, setOrderStatusFilter] = useState<PosOrderStatus | "all">("all");
  const [orderPage, setOrderPage] = useState(1);

  // Modals
  const [productModal, setProductModal] = useState<{ open: boolean; product: PosProduct | null }>({
    open: false,
    product: null,
  });
  const [vietQrModal, setVietQrModal] = useState<{ order: PosOrder; vietqr: VietQrPayload } | null>(null);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState<PosOrder | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [openingQrOrderId, setOpeningQrOrderId] = useState<string | null>(null);

  const productsQuery = useQuery({
    queryKey: ["pos", "products", branchId],
    queryFn: () => fetchPosProducts({ branchId }),
  });

  const activeSessionsQuery = useQuery({
    queryKey: ["seat-sessions", "active", branchId],
    queryFn: () => fetchActiveSeatSessions(branchId),
  });

  const ordersQuery = useQuery({
    queryKey: ["pos", "orders", branchId, orderStatusFilter, orderPage],
    queryFn: () =>
      fetchPosOrders({
        branchId,
        status: orderStatusFilter === "all" ? undefined : orderStatusFilter,
        page: orderPage,
        limit: 20,
      }),
  });

  const pendingOrdersCountQuery = useQuery({
    queryKey: ["pos", "orders", "pending-count", branchId],
    queryFn: () => fetchPosOrders({ branchId, status: "pending", page: 1, limit: 1 }),
  });

  const refreshPosData = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["pos", "products", branchId] }),
      queryClient.invalidateQueries({ queryKey: ["pos", "orders", branchId] }),
      queryClient.invalidateQueries({ queryKey: ["pos", "orders", "pending-count", branchId] }),
    ]);
  }, [branchId, queryClient]);

  // Cart handlers
  const cartQuantities: Record<string, number> = {};
  for (const item of cart) {
    cartQuantities[item.product.id] = item.quantity;
  }

  function handleAddToCart(product: PosProduct) {
    if (!product.isAvailable) return;
    setSubmitError(null);
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [...prev, { product, quantity: 1, note: "" }];
    });
  }

  function handleChangeQuantity(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => (item.product.id === productId ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0),
    );
  }

  function handleChangeNote(productId: string, note: string) {
    setCart((prev) => prev.map((item) => (item.product.id === productId ? { ...item, note } : item)));
  }

  function handleRemoveItem(productId: string) {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  }

  // Tạo đơn & Thanh toán
  const checkoutMutation = useMutation({
    mutationFn: async () => {
      const order = await createPosOrder({
        branchId,
        seatSessionId: customerMode === "session" && selectedSessionId ? selectedSessionId : undefined,
        customerId: customerMode === "customer" && selectedCustomer ? selectedCustomer.id : undefined,
        items: cart.map((item) => ({ productId: item.product.id, quantity: item.quantity })),
      });
      return payPosOrder(order.id, paymentMethod);
    },
    onSuccess: async (result) => {
      setSubmitError(null);
      setCart([]);
      setSelectedSessionId("");
      setSelectedCustomer(null);
      setCustomerMode("walk_in");
      await refreshPosData();

      if (result.vietqr) {
        setVietQrModal({ order: result.order, vietqr: result.vietqr });
      } else {
        toast.success("Thanh toán tiền mặt thành công!", {
          description: `Đơn ${result.order.invoiceCode ?? result.order.id.slice(0, 8)} đã được ghi nhận.`,
        });
      }
    },
    onError: (error) => {
      const msg = error instanceof Error ? error.message : "Không tạo được đơn hàng.";
      setSubmitError(msg);
      toast.error(msg);
    },
  });

  async function handleReopenQr(order: PosOrder) {
    setOpeningQrOrderId(order.id);
    try {
      const res = await payPosOrder(order.id, "vietqr");
      if (res.vietqr) {
        setVietQrModal({ order: res.order, vietqr: res.vietqr });
      } else {
        toast.success("Đơn hàng đã được thanh toán.");
        await refreshPosData();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không mở được mã VietQR.");
    } finally {
      setOpeningQrOrderId(null);
    }
  }

  const cancelOrderMutation = useMutation({
    mutationFn: ({ orderId, reason }: { orderId: string; reason: string }) => cancelPosOrder(orderId, reason),
    onSuccess: async (cancelled) => {
      toast.success(`Đã hủy đơn ${cancelled.invoiceCode ?? cancelled.id.slice(0, 8)}.`);
      setCancellingOrder(null);
      setCancelReason("");
      await refreshPosData();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Không hủy được đơn hàng.");
    },
  });

  // Gom lỗi 403 từ backend để hiển thị rõ ràng lên giao diện.
  const forbiddenError =
    (productsQuery.error instanceof ApiError && productsQuery.error.status === 403 ? productsQuery.error : null) ??
    (ordersQuery.error instanceof ApiError && ordersQuery.error.status === 403 ? ordersQuery.error : null);

  const pendingCount = pendingOrdersCountQuery.data?.pagination.total ?? 0;

  return (
    <>
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="font-mono text-xs text-neutral-600">/ D · Quầy bán hàng POS</p>
          <h1 className="text-2xl font-bold text-ink">Quầy bán hàng POS & VietQR</h1>
        </div>

        {/* Chuyển Tab: Bán hàng / Đơn trong ca */}
        <div className="flex gap-2" role="tablist" aria-label="Chế độ quầy POS">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "pos"}
            onClick={() => setActiveTab("pos")}
            className={cn(
              "rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
              activeTab === "pos"
                ? "border-ink bg-ink text-white"
                : "border-hairline bg-white text-neutral-600 hover:bg-concrete hover:text-ink",
            )}
          >
            Bán hàng (POS)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "orders"}
            onClick={() => setActiveTab("orders")}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
              activeTab === "orders"
                ? "border-ink bg-ink text-white"
                : "border-hairline bg-white text-neutral-600 hover:bg-concrete hover:text-ink",
            )}
          >
            <span>Đơn hàng trong ca</span>
            {pendingCount > 0 && (
              <Badge variant="signal" className="font-mono text-[10px]">
                {pendingCount}
              </Badge>
            )}
          </button>
        </div>
      </div>

      {/* Thanh chọn chi nhánh (Folder Tabs) */}
      <div className="flex flex-col">
        <BranchFolderTabs branches={branchTabs} fallbackCode={branchCode} />

        <div className="flex flex-col gap-5 border border-hairline bg-blueprint p-4 sm:p-5">
          {forbiddenError && (
            <div role="alert" className="rounded-[4px] border border-signal bg-white p-4 text-sm text-signal">
              {forbiddenError.message}
            </div>
          )}

          {activeTab === "pos" ? (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
              <ProductCatalogPanel
                products={productsQuery.data}
                isLoading={productsQuery.isPending}
                error={productsQuery.error}
                onRetry={() => void productsQuery.refetch()}
                search={search}
                onSearchChange={setSearch}
                category={category}
                onCategoryChange={setCategory}
                cartQuantities={cartQuantities}
                isManager={isManager}
                onAddToCart={handleAddToCart}
                onCreateProduct={() => setProductModal({ open: true, product: null })}
                onEditProduct={(product) => setProductModal({ open: true, product })}
              />

              <CartCheckoutPanel
                cart={cart}
                onChangeQuantity={handleChangeQuantity}
                onChangeNote={handleChangeNote}
                onRemoveItem={handleRemoveItem}
                onClearCart={() => setCart([])}
                activeSessions={activeSessionsQuery.data ?? []}
                sessionsLoading={activeSessionsQuery.isPending}
                customerMode={customerMode}
                onCustomerModeChange={setCustomerMode}
                selectedSessionId={selectedSessionId}
                onSelectedSessionIdChange={setSelectedSessionId}
                selectedCustomer={selectedCustomer}
                onSelectedCustomerChange={setSelectedCustomer}
                paymentMethod={paymentMethod}
                onPaymentMethodChange={setPaymentMethod}
                isSubmitting={checkoutMutation.isPending}
                submitError={submitError}
                onSubmit={() => {
                  setSubmitError(null);
                  checkoutMutation.mutate();
                }}
              />
            </div>
          ) : (
            <ShiftOrdersPanel
              data={ordersQuery.data}
              isLoading={ordersQuery.isPending}
              error={ordersQuery.error}
              onRetry={() => void ordersQuery.refetch()}
              statusFilter={orderStatusFilter}
              onStatusFilterChange={(status) => {
                setOrderStatusFilter(status);
                setOrderPage(1);
              }}
              page={orderPage}
              onPageChange={setOrderPage}
              openingQrOrderId={openingQrOrderId}
              onViewOrder={setDetailOrderId}
              onReopenQr={(order) => void handleReopenQr(order)}
              onCancelOrder={(order) => {
                setCancellingOrder(order);
                setCancelReason("");
              }}
            />
          )}
        </div>
      </div>

      {/* Modal Thêm / Sửa sản phẩm */}
      {productModal.open && (
        <ProductFormDialog
          branchId={branchId}
          branchLabel={branchLabel}
          product={productModal.product}
          onClose={() => setProductModal({ open: false, product: null })}
          onSaved={refreshPosData}
        />
      )}

      {/* Modal Thanh toán VietQR */}
      {vietQrModal && (
        <VietQrPaymentDialog
          order={vietQrModal.order}
          vietqr={vietQrModal.vietqr}
          onClose={() => setVietQrModal(null)}
          onPaid={async () => {
            await refreshPosData();
          }}
        />
      )}

      {/* Modal Chi tiết đơn hàng */}
      {detailOrderId && (
        <OrderDetailDialog
          orderId={detailOrderId}
          onClose={() => setDetailOrderId(null)}
          onReopenQr={(order) => void handleReopenQr(order)}
          onCancelOrder={(order) => {
            setCancellingOrder(order);
            setCancelReason("");
          }}
        />
      )}

      {/* Modal Xác nhận hủy đơn */}
      {cancellingOrder && (
        <Dialog
          title="Hủy đơn hàng chưa thanh toán"
          meta={cancellingOrder.invoiceCode ?? cancellingOrder.id.slice(0, 8).toUpperCase()}
          onClose={() => setCancellingOrder(null)}
          className="max-w-md"
        >
          <div className="flex flex-col gap-4">
            <p className="text-sm text-neutral-600">
              Đơn hàng sẽ chuyển sang trạng thái <strong className="text-ink">Đã hủy</strong> và hủy hóa đơn chờ thanh
              toán tương ứng.
            </p>
            <Input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Lý do hủy (mặc định: Hủy đơn tại quầy)"
              aria-label="Lý do hủy đơn"
            />
            <div className="flex justify-end gap-2 border-t border-hairline pt-3">
              <Button variant="outline" onClick={() => setCancellingOrder(null)} disabled={cancelOrderMutation.isPending}>
                Quay lại
              </Button>
              <Button
                disabled={cancelOrderMutation.isPending}
                onClick={() =>
                  cancelOrderMutation.mutate({
                    orderId: cancellingOrder.id,
                    reason: cancelReason,
                  })
                }
                className="bg-signal hover:bg-signal/90"
              >
                {cancelOrderMutation.isPending ? "Đang hủy..." : "Xác nhận hủy đơn"}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
