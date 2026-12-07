"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { PosProduct, ProductCategory } from "@/types/pos";
import { formatVnd } from "../branches/format";

const CATEGORY_TABS: { value: ProductCategory | "all"; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "drink", label: "Đồ uống" },
  { value: "food", label: "Đồ ăn" },
];

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  drink: "ĐỒ UỐNG",
  food: "ĐỒ ĂN",
};

function shortSku(id: string): string {
  return `SKU-${id.slice(0, 6).toUpperCase()}`;
}

interface ProductCatalogPanelProps {
  products: PosProduct[] | undefined;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  search: string;
  onSearchChange: (value: string) => void;
  category: ProductCategory | "all";
  onCategoryChange: (value: ProductCategory | "all") => void;
  cartQuantities: Record<string, number>;
  isManager: boolean;
  onAddToCart: (product: PosProduct) => void;
  onCreateProduct: () => void;
  onEditProduct: (product: PosProduct) => void;
}

export function ProductCatalogPanel({
  products,
  isLoading,
  error,
  onRetry,
  search,
  onSearchChange,
  category,
  onCategoryChange,
  cartQuantities,
  isManager,
  onAddToCart,
  onCreateProduct,
  onEditProduct,
}: ProductCatalogPanelProps) {
  const normalizedQuery = search.trim().toLowerCase();
  const visibleProducts = (products ?? []).filter((product) => {
    if (category !== "all" && product.category !== category) return false;
    if (!normalizedQuery) return true;
    const sku = shortSku(product.id).toLowerCase();
    return product.name.toLowerCase().includes(normalizedQuery) || sku.includes(normalizedQuery);
  });

  return (
    <div className="flex flex-col gap-4 border border-hairline bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-xs text-neutral-600">/ 01</span>
          <h2 className="text-base font-bold text-ink">Danh mục sản phẩm</h2>
          {products && <span className="font-mono text-xs text-neutral-600">({visibleProducts.length})</span>}
        </div>
        {isManager && (
          <Button variant="outline" onClick={onCreateProduct} className="h-9 px-4 text-xs">
            + Thêm sản phẩm
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Tìm theo tên món hoặc mã SKU..."
          aria-label="Tìm sản phẩm"
          className="sm:max-w-xs"
        />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc danh mục">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => onCategoryChange(tab.value)}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  active
                    ? "border-signal bg-signal text-white"
                    : "border-hairline bg-concrete text-neutral-600 hover:text-ink",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <div role="alert" className="flex flex-col gap-3 border border-signal bg-blueprint p-4 text-sm text-signal">
          <p>{error.message}</p>
          <div>
            <Button variant="outline" onClick={onRetry} className="h-9 px-4 text-xs">
              Thử lại
            </Button>
          </div>
        </div>
      ) : isLoading ? (
        <div className="flex flex-col gap-2">
          <p className="font-mono text-xs text-neutral-600">Đang kết nối máy chủ Basement...</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-36 w-full" />
            ))}
          </div>
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="border border-dashed border-hairline bg-blueprint p-8 text-center text-sm text-neutral-600">
          Không tìm thấy sản phẩm phù hợp tại chi nhánh này.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleProducts.map((product) => {
            const inCart = cartQuantities[product.id] ?? 0;
            const unavailable = !product.isAvailable;

            return (
              <article
                key={product.id}
                className={cn(
                  "flex flex-col justify-between gap-3 rounded-[4px] border p-3.5 transition-colors",
                  unavailable
                    ? "border-hairline bg-concrete/70 opacity-75"
                    : inCart > 0
                      ? "border-signal bg-white"
                      : "border-hairline bg-blueprint/60 hover:bg-white",
                )}
              >
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-neutral-600">{shortSku(product.id)}</span>
                    <Badge variant={product.category === "drink" ? "ink" : "neutral"} className="font-mono text-[10px]">
                      {CATEGORY_LABELS[product.category]}
                    </Badge>
                  </div>
                  <h3 className="text-sm font-semibold text-ink line-clamp-2">{product.name}</h3>
                  <div className="flex items-baseline justify-between gap-2 pt-1">
                    <span className="font-mono text-base font-bold text-ink">{formatVnd(product.price)}</span>
                    <span className={cn("font-mono text-xs font-semibold", unavailable ? "text-signal" : "text-available")}>
                      {unavailable ? "Tạm hết" : "Còn món"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-hairline pt-2.5">
                  <Button
                    variant={inCart > 0 ? "primary" : "outline"}
                    disabled={unavailable}
                    onClick={() => onAddToCart(product)}
                    className="h-9 flex-1 px-3 text-xs"
                  >
                    {unavailable ? "Tạm hết" : inCart > 0 ? `+ Thêm (${inCart})` : "+ Thêm vào giỏ"}
                  </Button>
                  {isManager && (
                    <button
                      type="button"
                      onClick={() => onEditProduct(product)}
                      className="h-9 shrink-0 rounded-full border border-hairline bg-white px-3 text-xs font-semibold text-neutral-600 transition-colors hover:bg-concrete hover:text-ink"
                    >
                      Sửa
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
