// Server-side only: imports the database client.
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { round2 } from "@/lib/api";
import { onCredit } from "@/lib/sales";
import { PAYMENTS, paidOn } from "@/lib/sales-server";
import {
  statementOf,
  type CustomerAccount,
  type OrderLine,
  type StatementLine,
  type SupplierAccount,
  type SupplierOrder,
  type SupplierPayment,
  type SuppliersData,
} from "@/lib/accounts";

type Db = Prisma.TransactionClient | typeof prisma;

const n = (v: unknown) => Number(v ?? 0);
export const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : undefined);

// --- Customers ---------------------------------------------------------------

/**
 * Balances, spend and order counts for a business's customers (or one of them).
 *
 * What someone owes is never stored. It is their opening balance, plus the unpaid
 * part of every sale made to them, less their payments, less goods they returned
 * for store credit.
 */
export async function customerAccounts(businessId: string, id?: string, db: Db = prisma): Promise<CustomerAccount[]> {
  const where = { businessId, ...(id ? { id } : {}) };
  const only = id ?? null;
  const [customers, paid, sales, credit, returned] = await Promise.all([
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
    db.$queryRaw<{ id: string; amount: number }[]>`
      SELECT s."customerId" AS id, sum(s."total" - coalesce(p.paid, 0))::float8 AS amount
      FROM "Sale" s
      LEFT JOIN LATERAL (SELECT sum(y."amount") AS paid FROM "Payment" y WHERE y."saleId" = s."id") p ON true
      WHERE s."businessId" = ${businessId} AND s."status" = 'COMPLETED' AND s."customerId" IS NOT NULL
        AND (${only}::text IS NULL OR s."customerId" = ${only}::text)
      GROUP BY 1`,
    db.$queryRaw<{ id: string; amount: number }[]>`
      SELECT s."customerId" AS id, sum(r."refundTotal")::float8 AS amount
      FROM "SaleReturn" r
      JOIN "Sale" s ON s."businessId" = r."businessId"
       AND upper(s."reference") = upper(regexp_replace(r."reference", '\\s', '', 'g'))
      WHERE r."businessId" = ${businessId} AND r."method" = 'Store credit' AND s."customerId" IS NOT NULL
        AND (${only}::text IS NULL OR s."customerId" = ${only}::text)
      GROUP BY 1`,
  ]);
  const paidBy = new Map(paid.map((p) => [p.customerId, n(p._sum.amount)]));
  const salesBy = new Map(sales.map((s) => [s.customerId, s]));
  const creditBy = new Map(credit.map((c) => [c.id, c.amount]));
  const returnedBy = new Map(returned.map((r) => [r.id, r.amount]));

  return customers.map((c) => {
    const collected = paidBy.get(c.id) ?? 0;
    const s = salesBy.get(c.id);
    const balance = round2(n(c.openingBalance) + (creditBy.get(c.id) ?? 0) - collected - (returnedBy.get(c.id) ?? 0));
    return {
      id: c.id,
      name: c.name,
      phone: c.phone ?? "",
      email: c.email ?? "",
      totalSpent: round2(n(c.openingSpent) + n(s?._sum.total)),
      orders: c.openingOrders + (s?._count._all ?? 0),
      creditBalance: Math.max(0, balance),
      balance,
      collected: round2(collected),
    };
  });
}

/** The dated lines that make up what one customer owes. They add up to their balance. */
export const customerStatement = async (businessId: string, id: string) =>
  statementOf((await customerEvents(businessId, id)).map(({ date, label, amount }) => ({ date, label, amount })));

/** Everything that ever changed what a customer owes, oldest first. `id` is the sale's, payment's or return's. */
export async function customerEvents(businessId: string, id: string, db: Db = prisma): Promise<(StatementLine & { id?: string })[]> {
  const [customer, sales, payments, returned] = await Promise.all([
    db.customer.findFirst({ where: { id, businessId }, select: { openingBalance: true } }),
    db.sale.findMany({
      where: { businessId, customerId: id, status: "COMPLETED" },
      select: { id: true, reference: true, createdAt: true, total: true, customerId: true, payments: PAYMENTS },
    }),
    db.accountPayment.findMany({
      where: { businessId, type: "CUSTOMER", customerId: id },
      select: { id: true, createdAt: true, amount: true, method: true },
    }),
    db.$queryRaw<{ id: string; at: Date; reference: string; amount: number }[]>`
      SELECT r."id", r."createdAt" AS at, s."reference", r."refundTotal"::float8 AS amount
      FROM "SaleReturn" r
      JOIN "Sale" s ON s."businessId" = r."businessId"
       AND upper(s."reference") = upper(regexp_replace(r."reference", '\\s', '', 'g'))
      WHERE r."businessId" = ${businessId} AND r."method" = 'Store credit' AND s."customerId" = ${id}`,
  ]);
  if (!customer) return [];
  const events: (StatementLine & { id?: string })[] = [
    ...sales.flatMap((s) => {
      const { total, paid } = paidOn(s);
      const amount = onCredit(total, paid);
      return amount > 0 ? [{ id: s.id, date: s.createdAt.toISOString(), label: `Receipt ${s.reference}`, amount }] : [];
    }),
    ...payments.map((p) => ({
      id: p.id,
      date: p.createdAt.toISOString(),
      label: p.method ? `Payment, ${p.method}` : "Payment",
      amount: -Number(p.amount),
    })),
    ...returned.map((r) => ({ id: r.id, date: r.at.toISOString(), label: `Returned goods, ${r.reference}`, amount: -r.amount })),
  ].sort((a, b) => a.date!.localeCompare(b.date!));
  const opening = n(customer.openingBalance);
  // Brought in when the customer was set up, so it comes before everything else.
  if (opening > 0) events.unshift({ date: null, label: "Balance brought forward", amount: opening });
  return events;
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
