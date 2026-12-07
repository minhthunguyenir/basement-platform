// Khớp với DTO của apps/api/src/pos (pos.service.ts, pos.schemas.ts).

export type ProductCategory = "drink" | "food";

export interface PosProduct {
  id: string;
  name: string;
  category: ProductCategory;
  defaultPrice: number;
  branchId: string | null;
  branchPrice: number | null;
  price: number;
  isAvailable: boolean;
  isActive: boolean;
  inBranchCatalog: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProductPayload {
  name: string;
  category: ProductCategory;
  defaultPrice: number;
  branchId?: string;
  price?: number | null;
  isAvailable?: boolean;
}

export interface UpdateProductPayload {
  name?: string;
  category?: ProductCategory;
  defaultPrice?: number;
  isAvailable?: boolean;
  branchId?: string;
  price?: number | null;
}

export type PosOrderStatus = "pending" | "paid" | "cancelled";

export interface PosOrderItem {
  id: string;
  productId: string;
  productName: string;
  category: ProductCategory;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  status: "active" | "void";
  voidReason: string | null;
}

export interface PosPayment {
  id: string;
  method: "cash" | "bank_transfer";
  amount: number;
  status: "pending" | "confirmed" | "cancelled";
  transferReference: string | null;
  confirmedAt: string | null;
  cancelReason: string | null;
  createdAt: string;
}

export interface PosOrder {
  id: string;
  branchId: string;
  status: PosOrderStatus;
  orderStatus: "open" | "confirmed" | "cancelled";
  invoiceId: string | null;
  invoiceCode: string | null;
  invoiceStatus: "unpaid" | "paid" | "cancelled" | null;
  totalAmount: number;
  paidAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
  customer: {
    id: string;
    fullName: string | null;
    phone: string | null;
    memberCode: string;
    isGuest: boolean;
  } | null;
  seatSession: {
    id: string;
    seatingType: "laptop" | "no_laptop";
    status: "active" | "closed" | "void";
    startedAt: string;
    endedAt: string | null;
  } | null;
  items: PosOrderItem[];
  payments: PosPayment[];
}

export interface PosOrderList {
  items: PosOrder[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreateOrderPayload {
  branchId: string;
  seatSessionId?: string;
  customerId?: string;
  items: { productId: string; quantity: number }[];
}

export type PayOrderMethod = "cash" | "vietqr";

export interface VietQrPayload {
  qrUrl: string;
  bankId: string;
  accountNo: string;
  accountName: string;
  template: string;
  amount: number;
  transferContent: string;
}

export interface PayOrderResult {
  order: PosOrder;
  payment: PosPayment | null;
  vietqr: VietQrPayload | null;
}

export interface CartItem {
  product: PosProduct;
  quantity: number;
  note: string;
}
