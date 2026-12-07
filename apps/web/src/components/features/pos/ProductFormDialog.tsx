"use client";

import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { createPosProduct, updatePosProduct } from "@/lib/pos-api";
import { cn } from "@/lib/utils";
import type { PosProduct, ProductCategory } from "@/types/pos";

interface ProductFormDialogProps {
  branchId: string;
  branchLabel: string;
  product: PosProduct | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function ProductFormDialog({ branchId, branchLabel, product, onClose, onSaved }: ProductFormDialogProps) {
  const isEditing = product !== null;
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState<ProductCategory>(product?.category ?? "drink");
  const [defaultPrice, setDefaultPrice] = useState(String(product?.defaultPrice ?? 25000));
  const [branchPrice, setBranchPrice] = useState(
    product?.branchPrice !== null && product?.branchPrice !== undefined ? String(product.branchPrice) : "",
  );
  const [isAvailable, setIsAvailable] = useState(product?.isAvailable ?? true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const parsedDefaultPrice = Number(defaultPrice);
      const parsedBranchPrice = branchPrice.trim() === "" ? null : Number(branchPrice);

      if (!name.trim()) {
        throw new Error("Vui lòng nhập tên sản phẩm.");
      }
      if (!Number.isInteger(parsedDefaultPrice) || parsedDefaultPrice < 0) {
        throw new Error("Giá mặc định phải là số nguyên không âm.");
      }
      if (parsedBranchPrice !== null && (!Number.isInteger(parsedBranchPrice) || parsedBranchPrice < 0)) {
        throw new Error("Giá riêng tại chi nhánh phải là số nguyên không âm.");
      }

      if (!isEditing) {
        return createPosProduct({
          name: name.trim(),
          category,
          defaultPrice: parsedDefaultPrice,
          branchId,
          price: parsedBranchPrice,
          isAvailable,
        });
      }

      const payload: Parameters<typeof updatePosProduct>[1] = {
        branchId,
        price: parsedBranchPrice,
        isAvailable,
      };
      if (name.trim() !== product.name) payload.name = name.trim();
      if (category !== product.category) payload.category = category;
      if (parsedDefaultPrice !== product.defaultPrice) payload.defaultPrice = parsedDefaultPrice;
      return updatePosProduct(product.id, payload);
    },
    onSuccess: async () => {
      toast.success(isEditing ? "Đã cập nhật món." : "Đã thêm món mới.");
      await onSaved();
      onClose();
    },
    onError: (error) => {
      setErrorMessage(error instanceof Error ? error.message : "Không lưu được sản phẩm.");
    },
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    mutation.mutate();
  }

  return (
    <Dialog
      title={isEditing ? "Cập nhật món & trạng thái phục vụ" : "Thêm món POS mới"}
      meta={branchLabel}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field label="Tên món" required>
          <Input
            id="pos-product-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ví dụ: Cà phê sữa đá"
            required
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Danh mục" required>
            <select
              id="pos-product-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ProductCategory)}
              className="h-11 w-full rounded-[4px] border border-hairline bg-white px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-signal"
            >
              <option value="drink">Đồ uống</option>
              <option value="food">Đồ ăn</option>
            </select>
          </Field>

          <Field label="Giá mặc định (VNĐ)" required>
            <Input
              id="pos-product-default-price"
              type="number"
              min={0}
              step={1000}
              value={defaultPrice}
              onChange={(e) => setDefaultPrice(e.target.value)}
              className="font-mono"
              required
            />
          </Field>
        </div>

        <Field label="Giá riêng chi nhánh (VNĐ)" hint="Để trống để dùng giá mặc định">
          <Input
            id="pos-product-branch-price"
            type="number"
            min={0}
            step={1000}
            value={branchPrice}
            onChange={(e) => setBranchPrice(e.target.value)}
            placeholder="Mặc định"
            className="font-mono"
          />
        </Field>

        {/* Công tắc bật/tắt trạng thái Còn món / Tạm hết */}
        <div className="flex items-center justify-between gap-3 rounded-[4px] border border-hairline bg-white p-3.5">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-ink">Trạng thái phục vụ tại chi nhánh</span>
            <span className="text-xs text-neutral-600">
              {isAvailable ? "Đang phục vụ (Còn món)" : "Tạm hết nguyên liệu — không cho phép thêm vào đơn"}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isAvailable}
            onClick={() => setIsAvailable((prev) => !prev)}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 font-mono text-xs font-semibold transition-colors",
              isAvailable
                ? "border-available bg-available text-white"
                : "border-signal bg-white text-signal",
            )}
          >
            <span
              className={cn("h-2 w-2 rounded-full", isAvailable ? "bg-white" : "bg-signal")}
              aria-hidden="true"
            />
            {isAvailable ? "Còn món" : "Tạm hết"}
          </button>
        </div>

        {errorMessage && (
          <p role="alert" className="rounded-[4px] border border-signal bg-white p-3 text-xs text-signal">
            {errorMessage}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-hairline pt-3">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Đóng
          </Button>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? "Đang lưu..." : isEditing ? "Lưu thay đổi" : "Tạo món"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
