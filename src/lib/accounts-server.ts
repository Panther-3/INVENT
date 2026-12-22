// Server-side only: imports the database client.
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { round2 } from "@/lib/api";
import { moveStock, productLookup } from "@/lib/sync-server";
import type { TokenPayload } from "@/lib/token";
import type {
  CustomerAccount,
  OrderLine,
  SupplierAccount,
  SupplierOrder,
  SupplierPayment,
  SuppliersData,
} from "@/lib/accounts";

type Db = Prisma.TransactionClient | typeof prisma;

const n = (v: unknown) => Number(v ?? 0);
export const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : undefined);
/** A YYYY-MM-DD day as stored in a DATE column. */
export const asDate = (v: string) => new Date(`${v}T00:00:00.000Z`);

// --- Customers ---------------------------------------------------------------

/** Balances, spend and order counts for a business's customers (or one of them). */
export async function customerAccounts(businessId: string, id?: string, db: Db = prisma): Promise<CustomerAccount[]> {
  const where = { businessId, ...(id ? { id } : {}) };
  const [customers, paid, sales] = await Promise.all([
    db.customer.findMany({ where, orderBy: { name: "asc" } }),
    db.accountPayment.groupBy({
      by: ["customerId"],
      where: { businessId, type: "CUSTOMER", customerId: id ?? { not: null } },
      _sum: { amount: true },
    }),
    db.sale.groupBy({
      by: ["customerId"],
      where: { businessId, customerId: id ?? { not: null }, status: { notIn: ["VOID", "SUSPENDED"] } },
      _sum: { total: true },
      _count: { _all: true },
    }),
  ]);
  const paidBy = new Map(paid.map((p) => [p.customerId, n(p._sum.amount)]));
  const salesBy = new Map(sales.map((s) => [s.customerId, s]));

  return customers.map((c) => {
    const collected = paidBy.get(c.id) ?? 0;
    const s = salesBy.get(c.id);
    return {
      id: c.id,
      name: c.name,
      phone: c.phone ?? "",
      email: c.email ?? "",
      totalSpent: round2(n(c.openingSpent) + n(s?._sum.total)),
      orders: c.openingOrders + (s?._count._all ?? 0),
      creditBalance: Math.max(0, round2(n(c.openingBalance) - collected)),
      collected: round2(collected),
    };
  });
}

/** Lock one customer's row for the rest of the transaction, so two payments can't both use the same balance. */
export async function lockCustomer(tx: Prisma.TransactionClient, businessId: string, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Customer" WHERE "id" = ${id} AND "businessId" = ${businessId} FOR UPDATE`;
  return rows.length > 0;
}

// --- Suppliers ---------------------------------------------------------------

/** Every supplier with what we owe them, their orders and the payments made. */
export async function suppliersData(businessId: string, db: Db = prisma): Promise<SuppliersData> {
  const [suppliers, orders, payments] = await Promise.all([
    db.supplier.findMany({ where: { businessId }, orderBy: { name: "asc" } }),
    db.purchaseOrder.findMany({ where: { businessId }, orderBy: [{ orderDate: "desc" }, { createdAt: "desc" }] }),
    db.accountPayment.findMany({
      where: { businessId, type: "SUPPLIER", supplierId: { not: null } },
      orderBy: { createdAt: "desc" },
      include: { purchaseOrder: { select: { number: true } } },
    }),
  ]);

  const paidOnOrder = new Map<string, number>();
  const paidToSupplier = new Map<string, number>();
  for (const p of payments) {
    if (p.purchaseOrderId) paidOnOrder.set(p.purchaseOrderId, (paidOnOrder.get(p.purchaseOrderId) ?? 0) + n(p.amount));
    paidToSupplier.set(p.supplierId!, (paidToSupplier.get(p.supplierId!) ?? 0) + n(p.amount));
  }

  const ordersBy: Record<string, SupplierOrder[]> = {};
  const orderedFrom = new Map<string, number>();
  const lastOrder = new Map<string, string>();
  for (const o of orders) {
    const date = day(o.orderDate)!;
    (ordersBy[o.supplierId] ??= []).push({
      id: o.id,
      number: o.number,
      date,
      status: o.status === "RECEIVED" ? "Received" : "Ordered",
      lines: (o.lines as unknown as OrderLine[]) ?? [],
      total: n(o.total),
      paid: round2(paidOnOrder.get(o.id) ?? 0),
      ...(o.expectedDate ? { expectedDate: day(o.expectedDate) } : {}),
      ...(o.receivedDate ? { receivedDate: day(o.receivedDate) } : {}),
      ...(o.reference ? { reference: o.reference } : {}),
      ...(o.notes ? { notes: o.notes } : {}),
    });
    orderedFrom.set(o.supplierId, (orderedFrom.get(o.supplierId) ?? 0) + n(o.total));
    if (!lastOrder.has(o.supplierId) || date > lastOrder.get(o.supplierId)!) lastOrder.set(o.supplierId, date);
  }

  const paymentsBy: Record<string, SupplierPayment[]> = {};
  for (const p of payments) {
    (paymentsBy[p.supplierId!] ??= []).push({
      id: p.id,
      date: p.createdAt.toISOString(),
      amount: n(p.amount),
      orderNumber: p.purchaseOrder?.number ?? p.reference ?? null,
      method: p.method,
    });
  }

  const list: SupplierAccount[] = suppliers.map((s) => ({
    id: s.id,
    name: s.name,
    contactName: s.contactName ?? "",
    phone: s.phone ?? "",
    email: s.email ?? "",
    address: s.address ?? "",
    categories: s.categories,
    rating: n(s.rating),
    onTimePct: s.onTimePct,
    // Everything ordered from them, less everything paid to them.
    outstanding: Math.max(0, round2((orderedFrom.get(s.id) ?? 0) - (paidToSupplier.get(s.id) ?? 0))),
    lastOrder: lastOrder.get(s.id) ?? "—",
  }));

  return { suppliers: list, orders: ordersBy, payments: paymentsBy };
}

/** Lock one purchase order's row for the rest of the transaction. */
export async function lockOrder(tx: Prisma.TransactionClient, businessId: string, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "PurchaseOrder" WHERE "id" = ${id} AND "businessId" = ${businessId} FOR UPDATE`;
  return rows.length > 0;
}

export async function paidOnOrder(tx: Db, orderId: string) {
  const agg = await tx.accountPayment.aggregate({ where: { purchaseOrderId: orderId }, _sum: { amount: true } });
  return n(agg._sum.amount);
}

/** Put a received order's goods into stock; what we paid becomes each product's cost price. */
export async function receiveLines(
  tx: Prisma.TransactionClient,
  auth: TokenPayload,
  order: { id: string; number: string; lines: unknown }
) {
  const lines = (order.lines as OrderLine[]) ?? [];
  const find = await productLookup(tx, auth.businessId, lines);
  const changes = lines.flatMap((l) => {
    const p = l.productId ? find(l) : null;
    return p ? [{ productId: p.id, delta: Math.round(l.quantity), costPrice: l.unitCost > 0 ? l.unitCost : undefined }] : [];
  });
  await moveStock(tx, changes, {
    type: "STOCK_IN", note: `Received ${order.number}`, userId: auth.sub, operationId: order.id, at: new Date(),
  });
}

// --- Supplier details sent from the form -------------------------------------

export const supplierSchema = z.object({
  name: z.string().trim().min(1, "Company name is required.").max(160),
  contactName: z.string().trim().max(120).optional().default(""),
  phone: z.string().trim().max(40).optional().default(""),
  email: z.union([z.literal(""), z.string().trim().email("That email address doesn't look right.").max(160)]).optional().default(""),
  address: z.string().trim().max(240).optional().default(""),
  categories: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
  rating: z.number().min(0, "Rating must be between 0 and 5.").max(5, "Rating must be between 0 and 5.").optional().default(0),
  onTimePct: z.number().int().min(0, "On-time % must be between 0 and 100.").max(100, "On-time % must be between 0 and 100.").optional().default(0),
});

export const supplierData = (s: z.infer<typeof supplierSchema>) => ({
  name: s.name,
  contactName: s.contactName || null,
  phone: s.phone || null,
  email: s.email || null,
  address: s.address || null,
  categories: [...new Set(s.categories)],
  rating: round2(s.rating),
  onTimePct: s.onTimePct,
});
