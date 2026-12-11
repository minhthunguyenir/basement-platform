import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import { Prisma } from '@prisma/client';
import { customerSelect, toCustomerView, type CustomerView } from '../accounts/account-view';
import { defaultOrganizationId } from '../auth/default-organization';
import { RlsContextService } from '../auth/rls-context.service';
import type { AuthUser } from '../auth/auth.types';
import { BranchRolePolicy } from '../authorization/branch-role.policy';
import { MANAGER_ROLES, STAFF_ROLES } from '../authorization/roles';
import { generateInvoiceCode, transferReferenceOf } from '../billing/invoice-code';
import { isUniqueViolation } from '../common/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CancelOrderDto,
  CreateOrderDto,
  CreateProductDto,
  ListOrdersQuery,
  ListProductsQuery,
  LookupPosCustomerQuery,
  PayOrderDto,
  ProductCategory,
  UpdateProductDto,
  VietQrWebhookDto,
} from './pos.schemas';
import {
  buildVietQrUrl,
  getVietQrWebhookActorId,
  resolveVietQrConfig,
  verifyVietQrWebhookSecret,
} from './vietqr.config';

type Tx = Prisma.TransactionClient;

const REF_SUFFIX_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const orderSelect = {
  id: true,
  organization_id: true,
  branch_id: true,
  seat_session_id: true,
  customer_id: true,
  status: true,
  cancel_reason: true,
  created_at: true,
  updated_at: true,
  users_orders_customer_id_organization_idTousers: {
    select: {
      id: true,
      full_name: true,
      phone: true,
      member_code: true,
      is_guest: true,
    },
  },
  seat_sessions: {
    select: {
      id: true,
      seating_type: true,
      status: true,
      started_at: true,
      ended_at: true,
    },
  },
  order_items: {
    orderBy: { created_at: 'asc' },
    select: {
      id: true,
      product_id: true,
      quantity: true,
      unit_price: true,
      status: true,
      void_reason: true,
      products: {
        select: {
          name: true,
          category: true,
        },
      },
    },
  },
  invoices: {
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      code: true,
      order_amount: true,
      total_amount: true,
      status: true,
      paid_at: true,
      created_at: true,
      payments: {
        orderBy: { created_at: 'asc' },
        select: {
          id: true,
          method: true,
          amount: true,
          status: true,
          transfer_reference: true,
          confirmed_at: true,
          cancel_reason: true,
          created_at: true,
        },
      },
    },
  },
} satisfies Prisma.ordersSelect;

type OrderRow = Prisma.ordersGetPayload<{ select: typeof orderSelect }>;

export interface PosProductView {
  id: string;
  name: string;
  category: ProductCategory;
  defaultPrice: number;
  branchId: string | null;
  branchPrice: number | null;
  price: number;
  /** Trạng thái còn món / tạm hết tại chi nhánh (hoặc toàn tổ chức nếu không gắn chi nhánh). */
  isAvailable: boolean;
  isActive: boolean;
  inBranchCatalog: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PosOrderItemView {
  id: string;
  productId: string;
  productName: string;
  category: ProductCategory;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  status: 'active' | 'void';
  voidReason: string | null;
}

export interface PosPaymentView {
  id: string;
  method: 'cash' | 'bank_transfer';
  amount: number;
  status: 'pending' | 'confirmed' | 'cancelled';
  transferReference: string | null;
  confirmedAt: Date | null;
  cancelReason: string | null;
  createdAt: Date;
}

export interface PosOrderView {
  id: string;
  branchId: string;
  /** Trạng thái POS chuẩn hóa: `pending` (chờ thanh toán), `paid` (đã thanh toán), `cancelled` (đã hủy). */
  status: 'pending' | 'paid' | 'cancelled';
  /** Trạng thái gốc của bảng `orders` trong DB (`open` | `confirmed` | `cancelled`). */
  orderStatus: 'open' | 'confirmed' | 'cancelled';
  invoiceId: string | null;
  invoiceCode: string | null;
  invoiceStatus: 'unpaid' | 'paid' | 'cancelled' | null;
  totalAmount: number;
  paidAt: Date | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  customer: {
    id: string;
    fullName: string | null;
    phone: string | null;
    memberCode: string;
    isGuest: boolean;
  } | null;
  seatSession: {
    id: string;
    seatingType: 'laptop' | 'no_laptop';
    status: 'active' | 'closed' | 'void';
    startedAt: Date;
    endedAt: Date | null;
  } | null;
  items: PosOrderItemView[];
  payments: PosPaymentView[];
}

export interface PosOrderListView {
  items: PosOrderView[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface VietQrPayloadView {
  qrUrl: string;
  bankId: string;
  accountNo: string;
  accountName: string;
  template: string;
  amount: number;
  transferContent: string;
}

export interface PayOrderResultView {
  order: PosOrderView;
  payment: PosPaymentView | null;
  vietqr: VietQrPayloadView | null;
}

export interface VietQrWebhookResultView {
  matched: boolean;
  alreadyPaid?: boolean;
  orderId?: string | null;
  invoiceId?: string;
  invoiceCode?: string;
  transferReference?: string;
  amount?: number;
  expectedAmount?: number;
  receivedAmount?: number;
  reason?: string;
}

function toOrderView(row: OrderRow): PosOrderView {
  const activeInvoice = row.invoices.find((inv) => inv.status !== 'cancelled') ?? row.invoices[0] ?? null;
  const activeItems = row.order_items.filter((item) => item.status === 'active');
  const computedTotal = activeItems.reduce((sum, item) => sum + item.unit_price * BigInt(item.quantity), 0n);
  const totalAmount = activeInvoice ? Number(activeInvoice.total_amount) : Number(computedTotal);

  let status: 'pending' | 'paid' | 'cancelled';
  if (row.status === 'cancelled') {
    status = 'cancelled';
  } else if (row.status === 'confirmed' || activeInvoice?.status === 'paid') {
    status = 'paid';
  } else {
    status = 'pending';
  }

  const customer = row.users_orders_customer_id_organization_idTousers;
  const session = row.seat_sessions;
  const payments: PosPaymentView[] = row.invoices.flatMap((inv) =>
    inv.payments.map((p) => ({
      id: p.id,
      method: p.method,
      amount: Number(p.amount),
      status: p.status,
      transferReference: p.transfer_reference,
      confirmedAt: p.confirmed_at,
      cancelReason: p.cancel_reason,
      createdAt: p.created_at,
    })),
  );

  return {
    id: row.id,
    branchId: row.branch_id,
    status,
    orderStatus: row.status,
    invoiceId: activeInvoice?.id ?? null,
    invoiceCode: activeInvoice?.code ?? null,
    invoiceStatus: activeInvoice?.status ?? null,
    totalAmount,
    paidAt: activeInvoice?.paid_at ?? null,
    cancelReason: row.cancel_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    customer: customer
      ? {
          id: customer.id,
          fullName: customer.full_name,
          phone: customer.phone,
          memberCode: customer.member_code,
          isGuest: customer.is_guest,
        }
      : null,
    seatSession: session
      ? {
          id: session.id,
          seatingType: session.seating_type,
          status: session.status,
          startedAt: session.started_at,
          endedAt: session.ended_at,
        }
      : null,
    items: row.order_items.map((item) => ({
      id: item.id,
      productId: item.product_id,
      productName: item.products.name,
      category: item.products.category,
      quantity: item.quantity,
      unitPrice: Number(item.unit_price),
      lineTotal: Number(item.unit_price * BigInt(item.quantity)),
      status: item.status,
      voidReason: item.void_reason,
    })),
    payments,
  };
}

function toProductView(
  product: {
    id: string;
    name: string;
    category: ProductCategory;
    default_price: bigint;
    deleted_at: Date | null;
    created_at: Date;
    updated_at: Date;
  },
  branchId: string | null,
  bp?: {
    price: bigint | null;
    deleted_at: Date | null;
  } | null,
): PosProductView {
  const effectiveBranch = bp ?? null;
  const inBranchCatalog = Boolean(effectiveBranch && effectiveBranch.deleted_at === null);
  const isAvailable = product.deleted_at === null && (branchId === null ? true : inBranchCatalog);
  const branchPrice = effectiveBranch?.price !== null && effectiveBranch?.price !== undefined ? Number(effectiveBranch.price) : null;
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    defaultPrice: Number(product.default_price),
    branchId,
    branchPrice,
    price: branchPrice ?? Number(product.default_price),
    isAvailable,
    isActive: isAvailable,
    inBranchCatalog,
    createdAt: product.created_at,
    updatedAt: product.updated_at,
  };
}

/** Trích xuất các mã nội dung chuyển khoản khả dĩ (vd. HD261207ABCDEF) từ nội dung giao dịch ngân hàng. */
function extractTransferReferences(rawContent: string): string[] {
  const normalized = rawContent.toUpperCase();
  const candidates = new Set<string>();
  const regex = /HD-?\d{6}-?[2-9A-Z]{6}(?:-[2-9A-Z]{1,6})?/g;
  for (const match of normalized.matchAll(regex)) {
    candidates.add(match[0].replaceAll('-', ''));
    candidates.add(match[0]);
  }
  const compact = normalized.replaceAll(/[^A-Z0-9]/g, '');
  if (compact.length >= 6 && compact.length <= 30) {
    candidates.add(compact);
  }
  return [...candidates];
}

/**
 * D. Quầy bán hàng POS & Thanh toán VietQR.
 * - Quản lý sản phẩm & trạng thái phục vụ chi nhánh (`products`, `branch_products`)
 * - Quản lý đơn hàng (`orders`, `order_items`, `invoices`)
 * - Thu tiền mặt, tạo mã VietQR, xác nhận thủ công & webhook đối soát tự động (`payments`)
 */
@Injectable()
export class PosService {
  constructor(
    private readonly rls: RlsContextService,
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  // =========================================================================
  // 1. Danh mục sản phẩm & trạng thái phục vụ chi nhánh
  // =========================================================================

  async listProducts(user: AuthUser, query: ListProductsQuery): Promise<PosProductView[]> {
    await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, query.branchId);
    return this.rls.run(async (tx) => {
      await this.assertBranchExists(tx, query.branchId);
      const products = await tx.products.findMany({
        where: {
          ...(query.category ? { category: query.category } : {}),
          ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
        },
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          category: true,
          default_price: true,
          deleted_at: true,
          created_at: true,
          updated_at: true,
          branch_products: {
            where: { branch_id: query.branchId },
            orderBy: { created_at: 'desc' },
            select: {
              price: true,
              deleted_at: true,
            },
          },
        },
      });

      const views = products.map((product) => {
        const activeBp = product.branch_products.find((bp) => bp.deleted_at === null) ?? product.branch_products[0] ?? null;
        return toProductView(product, query.branchId, activeBp);
      });

      const filterAvailable = query.isAvailable ?? query.isActive;
      if (filterAvailable !== undefined) {
        return views.filter((item) => item.isAvailable === filterAvailable);
      }
      return views;
    });
  }

  async lookupCustomerByPhone(query: LookupPosCustomerQuery): Promise<{ customer: CustomerView }> {
    const row = await this.rls.run((tx) =>
      tx.users.findFirst({
        where: {
          deleted_at: null,
          phone: query.phone,
        },
        select: customerSelect,
      }),
    );
    if (!row) {
      throw new NotFoundException('Không tìm thấy khách hàng với số điện thoại này.');
    }
    return { customer: toCustomerView(row) };
  }

  async createProduct(user: AuthUser, dto: CreateProductDto): Promise<PosProductView> {
    if (dto.branchId) {
      await this.authorization.authorize(BranchRolePolicy, 'has', user, MANAGER_ROLES, dto.branchId);
    }
    return this.rls.run(async (tx) => {
      if (dto.branchId) {
        await this.assertBranchExists(tx, dto.branchId);
      }
      let product;
      try {
        product = await tx.products.create({
          data: {
            organization_id: user.organizationId,
            name: dto.name,
            category: dto.category,
            default_price: BigInt(dto.defaultPrice),
          },
          select: {
            id: true,
            name: true,
            category: true,
            default_price: true,
            deleted_at: true,
            created_at: true,
            updated_at: true,
          },
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException('Tên sản phẩm đã tồn tại trong tổ chức.');
        }
        throw error;
      }

      let bp: { price: bigint | null; deleted_at: Date | null } | null = null;
      if (dto.branchId) {
        const now = dto.isAvailable === false ? await this.dbNow(tx) : null;
        bp = await tx.branch_products.create({
          data: {
            organization_id: user.organizationId,
            branch_id: dto.branchId,
            product_id: product.id,
            price: dto.price !== undefined && dto.price !== null ? BigInt(dto.price) : null,
            deleted_at: now,
          },
          select: { price: true, deleted_at: true },
        });
      }

      return toProductView(product, dto.branchId ?? null, bp);
    });
  }

  async updateProduct(user: AuthUser, productId: string, dto: UpdateProductDto): Promise<PosProductView> {
    if (dto.branchId) {
      await this.authorization.authorize(BranchRolePolicy, 'has', user, MANAGER_ROLES, dto.branchId);
    }
    return this.rls.run(async (tx) => {
      const existing = await tx.products.findFirst({
        where: { id: productId },
        select: {
          id: true,
          name: true,
          category: true,
          default_price: true,
          deleted_at: true,
          created_at: true,
          updated_at: true,
        },
      });
      if (!existing) {
        throw new NotFoundException('Không tìm thấy sản phẩm.');
      }

      if (dto.branchId) {
        await this.assertBranchExists(tx, dto.branchId);
      }

      const now = await this.dbNow(tx);
      const requestedAvailability = dto.isAvailable ?? dto.isActive;
      const productUpdateData: Prisma.productsUpdateInput = {};
      if (dto.name !== undefined) {
        productUpdateData.name = dto.name;
      }
      if (dto.category !== undefined) {
        productUpdateData.category = dto.category;
      }
      if (dto.defaultPrice !== undefined) {
        productUpdateData.default_price = BigInt(dto.defaultPrice);
      }
      if (requestedAvailability !== undefined && !dto.branchId) {
        productUpdateData.deleted_at = requestedAvailability ? null : now;
      }

      let updatedProduct = existing;
      if (Object.keys(productUpdateData).length > 0) {
        try {
          updatedProduct = await tx.products.update({
            where: { id: productId },
            data: productUpdateData,
            select: {
              id: true,
              name: true,
              category: true,
              default_price: true,
              deleted_at: true,
              created_at: true,
              updated_at: true,
            },
          });
        } catch (error) {
          if (isUniqueViolation(error)) {
            throw new ConflictException('Tên sản phẩm đã tồn tại trong tổ chức.');
          }
          throw error;
        }
      }

      let updatedBp: { price: bigint | null; deleted_at: Date | null } | null = null;
      if (dto.branchId) {
        const branchRows = await tx.branch_products.findMany({
          where: { branch_id: dto.branchId, product_id: productId },
          orderBy: { created_at: 'desc' },
          select: { id: true, price: true, deleted_at: true },
        });
        const activeBp = branchRows.find((r) => r.deleted_at === null) ?? branchRows[0] ?? null;

        const nextPrice =
          dto.price !== undefined
            ? dto.price === null
              ? null
              : BigInt(dto.price)
            : (activeBp?.price ?? null);
        const nextDeletedAt =
          requestedAvailability !== undefined ? (requestedAvailability ? null : now) : (activeBp?.deleted_at ?? null);

        if (activeBp) {
          updatedBp = await tx.branch_products.update({
            where: { id: activeBp.id },
            data: {
              price: nextPrice,
              deleted_at: nextDeletedAt,
            },
            select: { price: true, deleted_at: true },
          });
        } else {
          updatedBp = await tx.branch_products.create({
            data: {
              organization_id: user.organizationId,
              branch_id: dto.branchId,
              product_id: productId,
              price: nextPrice,
              deleted_at: nextDeletedAt,
            },
            select: { price: true, deleted_at: true },
          });
        }
      }

      return toProductView(updatedProduct, dto.branchId ?? null, updatedBp);
    });
  }

  // =========================================================================
  // 2. Quản lý đơn hàng POS
  // =========================================================================

  async listOrders(user: AuthUser, query: ListOrdersQuery): Promise<PosOrderListView> {
    await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, query.branchId);
    return this.rls.run(async (tx) => {
      await this.assertBranchExists(tx, query.branchId);

      const where: Prisma.ordersWhereInput = {
        branch_id: query.branchId,
      };

      if (query.status === 'pending' || query.status === 'open') {
        where.status = 'open';
      } else if (query.status === 'paid' || query.status === 'confirmed') {
        where.status = 'confirmed';
      } else if (query.status === 'cancelled') {
        where.status = 'cancelled';
      }

      if (query.date) {
        const startOfDay = new Date(`${query.date}T00:00:00+07:00`);
        const nextDay = new Date(startOfDay.getTime() + 86_400_000);
        where.created_at = { gte: startOfDay, lt: nextDay };
      } else if (query.from || query.to) {
        where.created_at = {
          ...(query.from ? { gte: new Date(query.from) } : {}),
          ...(query.to ? { lte: new Date(query.to) } : {}),
        };
      }

      const skip = (query.page - 1) * query.limit;
      const [total, rows] = await Promise.all([
        tx.orders.count({ where }),
        tx.orders.findMany({
          where,
          orderBy: { created_at: 'desc' },
          skip,
          take: query.limit,
          select: orderSelect,
        }),
      ]);

      return {
        items: rows.map(toOrderView),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
        },
      };
    });
  }

  async getOrder(user: AuthUser, orderId: string): Promise<PosOrderView> {
    return this.rls.run(async (tx) => {
      const row = await tx.orders.findFirst({
        where: { id: orderId },
        select: orderSelect,
      });
      if (!row) {
        throw new NotFoundException('Không tìm thấy đơn hàng.');
      }
      await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, row.branch_id);
      return toOrderView(row);
    });
  }

  async createOrder(user: AuthUser, dto: CreateOrderDto): Promise<PosOrderView> {
    await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, dto.branchId);
    return this.rls.run(async (tx) => {
      await this.assertBranchExists(tx, dto.branchId);

      let resolvedCustomerId = dto.customerId ?? null;
      if (dto.seatSessionId) {
        const session = await tx.seat_sessions.findFirst({
          where: { id: dto.seatSessionId, branch_id: dto.branchId },
          select: { id: true, customer_id: true, status: true },
        });
        if (!session) {
          throw new NotFoundException('Không tìm thấy phiên ngồi tại chi nhánh này.');
        }
        if (session.status === 'void') {
          throw new ConflictException('Không thể gắn đơn hàng vào phiên ngồi đã hủy.');
        }
        if (resolvedCustomerId && resolvedCustomerId !== session.customer_id) {
          throw new BadRequestException('Khách hàng không khớp với phiên ngồi đã chọn.');
        }
        resolvedCustomerId = session.customer_id;
      } else if (resolvedCustomerId) {
        const customer = await tx.users.findFirst({
          where: { id: resolvedCustomerId, deleted_at: null },
          select: { id: true },
        });
        if (!customer) {
          throw new NotFoundException('Không tìm thấy khách hàng.');
        }
      }

      // Gộp các dòng trùng productId để kiểm tra trạng thái phục vụ và tính tổng tiền chính xác.
      const qtyByProduct = new Map<string, number>();
      for (const item of dto.items) {
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) ?? 0) + item.quantity);
      }
      const productIds = [...qtyByProduct.keys()];

      const products = await tx.products.findMany({
        where: { id: { in: productIds }, deleted_at: null },
        select: {
          id: true,
          name: true,
          default_price: true,
          branch_products: {
            where: { branch_id: dto.branchId, deleted_at: null },
            select: { id: true, price: true },
          },
        },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      const preparedItems: { productId: string; quantity: number; unitPrice: bigint }[] = [];
      let totalAmount = 0n;

      for (const [productId, quantity] of qtyByProduct.entries()) {
        const product = productMap.get(productId);
        if (!product) {
          throw new NotFoundException(`Món (${productId}) không tồn tại hoặc đã ngừng phục vụ.`);
        }
        const bp = product.branch_products[0];
        if (!bp) {
          throw new ConflictException(`Món "${product.name}" hiện đang tạm hết tại chi nhánh này.`);
        }

        const unitPrice = bp.price ?? product.default_price;
        totalAmount += unitPrice * BigInt(quantity);
        preparedItems.push({ productId, quantity, unitPrice });
      }

      const now = await this.dbNow(tx);
      const isZeroAmount = totalAmount === 0n;

      const order = await tx.orders.create({
        data: {
          organization_id: user.organizationId,
          branch_id: dto.branchId,
          seat_session_id: dto.seatSessionId ?? null,
          customer_id: resolvedCustomerId,
          status: isZeroAmount ? 'confirmed' : 'open',
          created_by: user.id,
        },
        select: { id: true },
      });

      await tx.order_items.createMany({
        data: preparedItems.map((item) => ({
          organization_id: user.organizationId,
          branch_id: dto.branchId,
          order_id: order.id,
          product_id: item.productId,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          status: 'active',
        })),
      });

      await tx.invoices.create({
        data: {
          organization_id: user.organizationId,
          branch_id: dto.branchId,
          customer_id: resolvedCustomerId,
          order_id: order.id,
          code: generateInvoiceCode(now),
          seat_amount: 0n,
          order_amount: totalAmount,
          total_amount: totalAmount,
          status: isZeroAmount ? 'paid' : 'unpaid',
          paid_at: isZeroAmount ? now : null,
          created_by: user.id,
        },
      });

      const created = await tx.orders.findFirstOrThrow({
        where: { id: order.id },
        select: orderSelect,
      });
      return toOrderView(created);
    });
  }

  async cancelOrder(user: AuthUser, orderId: string, dto: CancelOrderDto): Promise<PosOrderView> {
    return this.rls.run(async (tx) => {
      const current = await tx.orders.findFirst({
        where: { id: orderId },
        select: {
          id: true,
          branch_id: true,
          status: true,
          invoices: {
            select: { id: true, status: true },
          },
        },
      });
      if (!current) {
        throw new NotFoundException('Không tìm thấy đơn hàng.');
      }
      await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, current.branch_id);

      if (current.status === 'cancelled') {
        throw new ConflictException('Đơn hàng đã bị hủy.');
      }
      if (current.status === 'confirmed' || current.invoices.some((inv) => inv.status === 'paid')) {
        throw new ConflictException('Không thể hủy đơn hàng đã thanh toán.');
      }

      const reason = dto.reason ?? 'Hủy đơn tại quầy';
      const { count } = await tx.orders.updateMany({
        where: { id: orderId, status: 'open' },
        data: {
          status: 'cancelled',
          cancelled_by: user.id,
          cancel_reason: reason,
        },
      });
      if (count === 0) {
        throw new ConflictException('Đơn hàng không còn ở trạng thái chờ thanh toán.');
      }

      const unpaidInvoiceIds = current.invoices.filter((inv) => inv.status === 'unpaid').map((inv) => inv.id);
      if (unpaidInvoiceIds.length > 0) {
        await tx.payments.updateMany({
          where: { invoice_id: { in: unpaidInvoiceIds }, status: 'pending' },
          data: {
            status: 'cancelled',
            cancelled_by: user.id,
            cancel_reason: reason,
          },
        });
        await tx.invoices.updateMany({
          where: { id: { in: unpaidInvoiceIds }, status: 'unpaid' },
          data: {
            status: 'cancelled',
            cancelled_by: user.id,
            cancel_reason: reason,
          },
        });
      }

      const cancelled = await tx.orders.findFirstOrThrow({
        where: { id: orderId },
        select: orderSelect,
      });
      return toOrderView(cancelled);
    });
  }

  // =========================================================================
  // 3. Thanh toán Tiền mặt & VietQR
  // =========================================================================

  async payOrder(user: AuthUser, orderId: string, dto: PayOrderDto): Promise<PayOrderResultView> {
    return this.rls.run(async (tx) => {
      const order = await tx.orders.findFirst({
        where: { id: orderId },
        select: {
          id: true,
          organization_id: true,
          branch_id: true,
          customer_id: true,
          status: true,
          order_items: {
            where: { status: 'active' },
            select: { quantity: true, unit_price: true },
          },
          invoices: {
            where: { status: { not: 'cancelled' } },
            orderBy: { created_at: 'desc' },
            select: {
              id: true,
              code: true,
              total_amount: true,
              status: true,
              payments: {
                orderBy: { created_at: 'desc' },
                select: {
                  id: true,
                  method: true,
                  amount: true,
                  status: true,
                  transfer_reference: true,
                  confirmed_at: true,
                  cancel_reason: true,
                  created_at: true,
                },
              },
            },
          },
        },
      });
      if (!order) {
        throw new NotFoundException('Không tìm thấy đơn hàng.');
      }
      await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, order.branch_id);

      if (order.status === 'cancelled') {
        throw new ConflictException('Đơn hàng đã bị hủy.');
      }
      if (order.status === 'confirmed') {
        throw new ConflictException('Đơn hàng đã được thanh toán.');
      }

      const now = await this.dbNow(tx);
      let invoice = order.invoices[0];
      if (!invoice) {
        const orderAmount = order.order_items.reduce((sum, item) => sum + item.unit_price * BigInt(item.quantity), 0n);
        const createdInvoice = await tx.invoices.create({
          data: {
            organization_id: order.organization_id,
            branch_id: order.branch_id,
            customer_id: order.customer_id,
            order_id: order.id,
            code: generateInvoiceCode(now),
            seat_amount: 0n,
            order_amount: orderAmount,
            total_amount: orderAmount,
            status: orderAmount === 0n ? 'paid' : 'unpaid',
            paid_at: orderAmount === 0n ? now : null,
            created_by: user.id,
          },
          select: { id: true, code: true, total_amount: true, status: true },
        });
        invoice = { ...createdInvoice, payments: [] };
      }

      if (invoice.status === 'paid') {
        throw new ConflictException('Đơn hàng đã được thanh toán.');
      }

      if (invoice.total_amount === 0n) {
        await tx.invoices.updateMany({
          where: { id: invoice.id, status: 'unpaid' },
          data: { status: 'paid', paid_at: now },
        });
        await tx.orders.updateMany({
          where: { id: order.id, status: 'open' },
          data: { status: 'confirmed' },
        });
        const updatedOrder = await tx.orders.findFirstOrThrow({ where: { id: order.id }, select: orderSelect });
        return { order: toOrderView(updatedOrder), payment: null, vietqr: null };
      }

      if (dto.method === 'cash') {
        await tx.payments.updateMany({
          where: { invoice_id: invoice.id, status: 'pending' },
          data: {
            status: 'cancelled',
            cancelled_by: user.id,
            cancel_reason: 'Chuyển sang thanh toán tiền mặt',
          },
        });

        const { count } = await tx.invoices.updateMany({
          where: { id: invoice.id, status: 'unpaid' },
          data: { status: 'paid', paid_at: now },
        });
        if (count === 0) {
          throw new ConflictException('Đơn hàng đã được thanh toán.');
        }

        await tx.orders.updateMany({
          where: { id: order.id, status: 'open' },
          data: { status: 'confirmed' },
        });

        const payment = await tx.payments.create({
          data: {
            organization_id: order.organization_id,
            branch_id: order.branch_id,
            invoice_id: invoice.id,
            method: 'cash',
            amount: invoice.total_amount,
            status: 'confirmed',
            transfer_reference: null,
            created_by: user.id,
            confirmed_by: user.id,
            confirmed_at: now,
          },
          select: {
            id: true,
            method: true,
            amount: true,
            status: true,
            transfer_reference: true,
            confirmed_at: true,
            cancel_reason: true,
            created_at: true,
          },
        });

        const updatedOrder = await tx.orders.findFirstOrThrow({ where: { id: order.id }, select: orderSelect });
        return {
          order: toOrderView(updatedOrder),
          payment: {
            id: payment.id,
            method: payment.method,
            amount: Number(payment.amount),
            status: payment.status,
            transferReference: payment.transfer_reference,
            confirmedAt: payment.confirmed_at,
            cancelReason: payment.cancel_reason,
            createdAt: payment.created_at,
          },
          vietqr: null,
        };
      }

      // Phương thức VietQR (`vietqr` / `bank_transfer`): tái sử dụng payment pending nếu đã tồn tại.
      let pendingPayment = invoice.payments.find((p) => p.method === 'bank_transfer' && p.status === 'pending') ?? null;
      if (!pendingPayment) {
        const transferReference = await this.allocateTransferReference(tx, invoice.code);
        pendingPayment = await tx.payments.create({
          data: {
            organization_id: order.organization_id,
            branch_id: order.branch_id,
            invoice_id: invoice.id,
            method: 'bank_transfer',
            amount: invoice.total_amount,
            status: 'pending',
            transfer_reference: transferReference,
            created_by: user.id,
          },
          select: {
            id: true,
            method: true,
            amount: true,
            status: true,
            transfer_reference: true,
            confirmed_at: true,
            cancel_reason: true,
            created_at: true,
          },
        });
      }

      const org = await tx.organizations.findFirst({
        select: { bank_bin: true, bank_account_number: true, bank_account_name: true },
      });
      const vietQrConfig = resolveVietQrConfig(org ?? undefined);
      const amountNum = Number(invoice.total_amount);
      const transferContent = pendingPayment.transfer_reference ?? transferReferenceOf(invoice.code);
      const qrUrl = buildVietQrUrl(vietQrConfig, amountNum, transferContent);

      const updatedOrder = await tx.orders.findFirstOrThrow({ where: { id: order.id }, select: orderSelect });
      return {
        order: toOrderView(updatedOrder),
        payment: {
          id: pendingPayment.id,
          method: pendingPayment.method,
          amount: Number(pendingPayment.amount),
          status: pendingPayment.status,
          transferReference: pendingPayment.transfer_reference,
          confirmedAt: pendingPayment.confirmed_at,
          cancelReason: pendingPayment.cancel_reason,
          createdAt: pendingPayment.created_at,
        },
        vietqr: {
          qrUrl,
          bankId: vietQrConfig.bankId,
          accountNo: vietQrConfig.accountNo,
          accountName: vietQrConfig.accountName,
          template: vietQrConfig.template,
          amount: amountNum,
          transferContent,
        },
      };
    });
  }

  async confirmVietQr(user: AuthUser, orderId: string): Promise<PosOrderView> {
    return this.rls.run(async (tx) => {
      const order = await tx.orders.findFirst({
        where: { id: orderId },
        select: {
          id: true,
          organization_id: true,
          branch_id: true,
          status: true,
          invoices: {
            where: { status: { not: 'cancelled' } },
            orderBy: { created_at: 'desc' },
            select: {
              id: true,
              code: true,
              total_amount: true,
              status: true,
              payments: {
                where: { method: 'bank_transfer', status: 'pending' },
                orderBy: { created_at: 'desc' },
                select: { id: true },
              },
            },
          },
        },
      });
      if (!order) {
        throw new NotFoundException('Không tìm thấy đơn hàng.');
      }
      await this.authorization.authorize(BranchRolePolicy, 'has', user, STAFF_ROLES, order.branch_id);

      if (order.status === 'cancelled') {
        throw new ConflictException('Đơn hàng đã bị hủy.');
      }
      if (order.status === 'confirmed') {
        throw new ConflictException('Đơn hàng đã được thanh toán.');
      }

      const invoice = order.invoices[0];
      if (!invoice || invoice.status !== 'unpaid') {
        throw new ConflictException('Đơn hàng không có hóa đơn chưa thanh toán.');
      }

      const now = await this.dbNow(tx);
      const { count } = await tx.invoices.updateMany({
        where: { id: invoice.id, status: 'unpaid' },
        data: { status: 'paid', paid_at: now },
      });
      if (count === 0) {
        throw new ConflictException('Đơn hàng đã được thanh toán.');
      }

      await tx.orders.updateMany({
        where: { id: order.id, status: 'open' },
        data: { status: 'confirmed' },
      });

      const pendingPayment = invoice.payments[0];
      if (pendingPayment) {
        await tx.payments.update({
          where: { id: pendingPayment.id },
          data: {
            status: 'confirmed',
            confirmed_by: user.id,
            confirmed_at: now,
          },
        });
      } else if (invoice.total_amount > 0n) {
        const transferReference = await this.allocateTransferReference(tx, invoice.code);
        await tx.payments.create({
          data: {
            organization_id: order.organization_id,
            branch_id: order.branch_id,
            invoice_id: invoice.id,
            method: 'bank_transfer',
            amount: invoice.total_amount,
            status: 'confirmed',
            transfer_reference: transferReference,
            created_by: user.id,
            confirmed_by: user.id,
            confirmed_at: now,
          },
        });
      }

      const updatedOrder = await tx.orders.findFirstOrThrow({ where: { id: order.id }, select: orderSelect });
      return toOrderView(updatedOrder);
    });
  }

  async handleVietQrWebhook(secretHeader: string | undefined, dto: VietQrWebhookDto): Promise<VietQrWebhookResultView> {
    if (!verifyVietQrWebhookSecret(secretHeader)) {
      throw new UnauthorizedException('Webhook secret không hợp lệ.');
    }

    const rawContent = (dto.transferContent ?? dto.content ?? dto.description ?? '').trim();
    const receivedAmount = BigInt(Math.round(dto.amount ?? dto.transferAmount ?? 0));
    const candidates = extractTransferReferences(rawContent);
    if (candidates.length === 0) {
      return { matched: false, reason: 'Không tìm thấy mã đơn/nội dung chuyển khoản hợp lệ.' };
    }

    const actorId = getVietQrWebhookActorId();
    return this.prisma.withContext({ organizationId: defaultOrganizationId(), userId: actorId }, async (tx) => {
      // 1) Tìm trước theo payment `bank_transfer` đã tạo từ bước pay(vietqr)
      const matchedPayment = await tx.payments.findFirst({
        where: {
          method: 'bank_transfer',
          transfer_reference: { in: candidates },
        },
        orderBy: { created_at: 'desc' },
        select: {
          id: true,
          status: true,
          transfer_reference: true,
          invoice_id: true,
          invoices: {
            select: {
              id: true,
              organization_id: true,
              branch_id: true,
              order_id: true,
              code: true,
              total_amount: true,
              status: true,
            },
          },
        },
      });

      let invoice = matchedPayment?.invoices ?? null;

      // 2) Fallback: tìm trực tiếp theo mã hóa đơn nếu khách chuyển khoản trước khi tạo bản ghi payment pending
      if (!invoice) {
        const possibleCodes = candidates
          .filter((c) => /^HD\d{6}[2-9A-Z]{6}$/.test(c))
          .map((c) => `HD-${c.slice(2, 8)}-${c.slice(8, 14)}`);
        if (possibleCodes.length > 0) {
          invoice = await tx.invoices.findFirst({
            where: { code: { in: possibleCodes } },
            select: {
              id: true,
              organization_id: true,
              branch_id: true,
              order_id: true,
              code: true,
              total_amount: true,
              status: true,
            },
          });
        }
      }

      if (!invoice) {
        return { matched: false, reason: 'Không tìm thấy hóa đơn khớp với nội dung chuyển khoản.' };
      }

      if (invoice.status === 'paid') {
        return {
          matched: true,
          alreadyPaid: true,
          orderId: invoice.order_id,
          invoiceId: invoice.id,
          invoiceCode: invoice.code,
          transferReference: matchedPayment?.transfer_reference ?? transferReferenceOf(invoice.code),
          amount: Number(receivedAmount),
        };
      }

      if (invoice.status === 'cancelled') {
        return {
          matched: false,
          orderId: invoice.order_id,
          invoiceId: invoice.id,
          invoiceCode: invoice.code,
          reason: 'Hóa đơn đã bị hủy.',
        };
      }

      if (receivedAmount < invoice.total_amount) {
        return {
          matched: false,
          orderId: invoice.order_id,
          invoiceId: invoice.id,
          invoiceCode: invoice.code,
          expectedAmount: Number(invoice.total_amount),
          receivedAmount: Number(receivedAmount),
          reason: 'Số tiền chuyển khoản chưa đủ tổng tiền hóa đơn.',
        };
      }

      const now = await this.dbNow(tx);
      const { count } = await tx.invoices.updateMany({
        where: { id: invoice.id, status: 'unpaid' },
        data: { status: 'paid', paid_at: now },
      });
      if (count === 0) {
        return {
          matched: true,
          alreadyPaid: true,
          orderId: invoice.order_id,
          invoiceId: invoice.id,
          invoiceCode: invoice.code,
          transferReference: matchedPayment?.transfer_reference ?? transferReferenceOf(invoice.code),
          amount: Number(receivedAmount),
        };
      }

      if (invoice.order_id) {
        await tx.orders.updateMany({
          where: { id: invoice.order_id, status: 'open' },
          data: { status: 'confirmed' },
        });
      }

      let finalReference = matchedPayment?.transfer_reference ?? transferReferenceOf(invoice.code);
      if (matchedPayment && matchedPayment.status === 'pending') {
        await tx.payments.update({
          where: { id: matchedPayment.id },
          data: {
            status: 'confirmed',
            confirmed_by: actorId,
            confirmed_at: now,
          },
        });
      } else if (invoice.total_amount > 0n) {
        finalReference = await this.allocateTransferReference(tx, invoice.code);
        await tx.payments.create({
          data: {
            organization_id: invoice.organization_id,
            branch_id: invoice.branch_id,
            invoice_id: invoice.id,
            method: 'bank_transfer',
            amount: invoice.total_amount,
            status: 'confirmed',
            transfer_reference: finalReference,
            created_by: actorId,
            confirmed_by: actorId,
            confirmed_at: now,
          },
        });
      }

      return {
        matched: true,
        alreadyPaid: false,
        orderId: invoice.order_id,
        invoiceId: invoice.id,
        invoiceCode: invoice.code,
        transferReference: finalReference,
        amount: Number(receivedAmount),
      };
    });
  }

  // =========================================================================
  // Helpers
  // =========================================================================

  private async assertBranchExists(tx: Tx, branchId: string): Promise<void> {
    const branch = await tx.branches.findFirst({ where: { id: branchId, deleted_at: null }, select: { id: true } });
    if (!branch) {
      throw new NotFoundException('Không tìm thấy chi nhánh.');
    }
  }

  /**
   * Tạo `transfer_reference` duy nhất trong tổ chức (<= 30 ký tự) cho `payments`.
   * Nếu lần tạo trước đã bị hủy và chiếm mất `HDYYMMDDXXXXXX`, nối thêm hậu tố ngắn ngẫu nhiên.
   */
  private async allocateTransferReference(tx: Tx, invoiceCode: string): Promise<string> {
    const base = transferReferenceOf(invoiceCode);
    const existing = await tx.payments.findFirst({
      where: { transfer_reference: base },
      select: { id: true },
    });
    if (!existing) {
      return base;
    }
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += REF_SUFFIX_ALPHABET[randomInt(REF_SUFFIX_ALPHABET.length)];
    }
    return `${base}-${suffix}`.slice(0, 30);
  }

  private async dbNow(tx: Tx): Promise<Date> {
    const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
    return now;
  }
}
