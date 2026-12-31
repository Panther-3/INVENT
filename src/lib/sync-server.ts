// Server side of the sync: validates each change and applies it exactly once.
import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, errorCode, fail, recordedAt, requireUser, round2 } from "@/lib/api";
import { customerAccounts, lockCustomer } from "@/lib/accounts-server";
import { EXPENSE_CATEGORIES } from "@/lib/finance";
import { can, type Permission } from "@/lib/permissions";
import { createOrder, orderSchema, paidOnOrder, lockOrder, receiveOrder, receiveSchema } from "@/lib/orders-server";
import { quietly, saveBalanceReceipt, savePaymentReceipt, saveSaleReceipt } from "@/lib/receipts-server";
import { Refused } from "@/lib/refused";
import { moveStock, productLookup } from "@/lib/stock-server";
import {
  PRODUCT_FIELDS,
  type EditConflict,
  type FieldValue,
  type OpType,
  type ProductField,
  type ServerProduct,
  type SyncResult,
} from "@/lib/sync";
import type { TokenPayload } from "@/lib/token";
import type { Role } from "@/types";

type Tx = Prisma.TransactionClient;
interface Ctx {
  tx: Tx;
  auth: TokenPayload;
  opId: string;
  at: Date;
  touched: Set<string>; // product ids whose figures changed
}
type Outcome = { conflicts?: EditConflict[] };

async function warnOversold(ctx: Ctx, oversold: { name: string; quantity: number }[]) {
  if (oversold.length === 0) return;
  await ctx.tx.notification.create({
    data: {
      businessId: ctx.auth.businessId,
      type: "stock",
      title: "Sold more than the recorded stock",
      body: `${oversold.map((o) => `${o.name} (${o.quantity})`).join(", ")}. Count the shelf and correct it in Inventory.`.slice(0, 500),
      href: "/inventory",
    },
  });
}

// --- Sales ---------------------------------------------------------------------

const METHOD_TO_DB = { Cash: "CASH", "Mobile Money": "MOBILE_MONEY", Card: "CARD" } as const;

const saleSchema = z.object({
  reference: z.string().min(1).max(40),
  method: z.enum(["Cash", "Mobile Money", "Card"]),
  tax: z.number().min(0),
  discount: z.number().min(0).default(0),
  // Paid on the spot. Left out by older versions of the app, where it was always everything.
  paid: z.number().min(0).optional(),
  // The cash handed over, when it was more than the total. Only for the change on the receipt.
  received: z.number().min(0).max(10_000_000).optional(),
  // Who bought it. The rest of what they didn't pay goes on this customer's account.
  customer: z
    .object({
      id: z.string().min(1).max(64),
      name: z.string().trim().min(1).max(120),
      phone: z.string().trim().max(40).optional(),
      isNew: z.boolean().optional(), // typed in at the till, so the database may not have them yet
    })
    .optional(),
  items: z
    .array(
      z.object({
        productId: z.string().max(64).optional(),
        sku: z.string().max(120),
        name: z.string().min(1).max(300),
        unitPrice: z.number().positive(),
        unitCost: z.number().min(0),
        quantity: z.number().int().positive(),
      })
    )
    .min(1)
    .max(500),
});

const digits = (v?: string | null) => (v ?? "").replace(/\D/g, "");

/**
 * The customer a sale belongs to, adding them if they were typed in at the till.
 * Two tills can add the same person while offline: the same name with the same (or
 * no) phone number is one customer, a different number is somebody else.
 */
async function saleCustomer(
  { tx, auth, at }: Ctx,
  c: NonNullable<z.infer<typeof saleSchema>["customer"]>
): Promise<string> {
  const known = await tx.customer.findFirst({ where: { id: c.id, businessId: auth.businessId }, select: { id: true } });
  if (known) return known.id;
  if (!c.isNew) throw new Refused("That customer no longer exists.");
  // One new customer at a time per business, so two sales can't both add them.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"customer:" + auth.businessId}))::text`;
  const namesakes = await tx.customer.findMany({
    where: { businessId: auth.businessId, name: { startsWith: c.name, mode: "insensitive" } },
    select: { id: true, name: true, phone: true },
  });
  const phone = digits(c.phone);
  const numbered = `${c.name} (${c.phone})`.toLowerCase();
  const same = namesakes.find(
    (x) =>
      (x.name.toLowerCase() === c.name.toLowerCase() && (!phone || !digits(x.phone) || digits(x.phone) === phone)) ||
      (!!phone && x.name.toLowerCase() === numbered)
  );
  if (same) return same.id;
  const taken = namesakes.some((x) => x.name.toLowerCase() === c.name.toLowerCase());
  const created = await tx.customer.create({
    data: {
      id: c.id,
      businessId: auth.businessId,
      name: taken ? `${c.name} (${c.phone})` : c.name,
      phone: c.phone || null,
      createdAt: at,
    },
    select: { id: true },
  });
  return created.id;
}

/**
 * A sale has already happened in the shop by the time it arrives, so it is
 * never turned away for lack of stock. If two devices sold the last item, both
 * sales count, stock goes below zero, and everyone is told to count the shelf.
 */
async function applySale(ctx: Ctx, s: z.infer<typeof saleSchema>): Promise<Outcome> {
  const { tx, auth, opId, at } = ctx;
  const existing = await tx.sale.findUnique({ where: { id: opId }, select: { businessId: true } });
  if (existing) {
    if (existing.businessId !== auth.businessId) throw new Refused("Invalid sale");
    return {}; // saved before stock was shared; its reply never reached the device
  }

  const find = await productLookup(tx, auth.businessId, s.items);
  const items = s.items.map((i) => {
    const p = find(i);
    return {
      productId: p?.id ?? null,
      name: i.name,
      unitPrice: i.unitPrice,
      // The shop's own cost price, not the device's.
      unitCost: p && Number(p.costPrice) > 0 ? Number(p.costPrice) : i.unitCost,
      quantity: i.quantity,
      lineTotal: round2(i.unitPrice * i.quantity),
    };
  });
  const subtotal = round2(items.reduce((a, i) => a + i.lineTotal, 0));
  const tax = round2(s.tax);
  const discount = round2(s.discount);
  const total = round2(subtotal - discount + tax);
  if (total < 0) throw new Refused("Discount is larger than the sale");

  const paid = Math.min(total, round2(s.paid ?? total));
  if (paid < total && !s.customer) throw new Refused("A sale that isn't fully paid needs a customer.");
  const customerId = s.customer ? await saleCustomer(ctx, s.customer) : null;

  // Two devices can print the same receipt number while offline. Keep both sales.
  const clash = await tx.sale.findUnique({ where: { reference: s.reference }, select: { id: true } });
  const reference = clash ? `${s.reference}-${opId.slice(-4).toUpperCase()}` : s.reference;

  await tx.sale.create({
    data: {
      id: opId,
      businessId: auth.businessId,
      cashierId: auth.sub,
      customerId,
      reference,
      subtotal,
      discount,
      tax,
      total,
      createdAt: at,
      items: { create: items },
      ...(paid > 0 ? { payments: { create: { method: METHOD_TO_DB[s.method], amount: paid, createdAt: at } } } : {}),
    },
  });

  const sold = items.flatMap((i) => (i.productId ? [{ productId: i.productId, delta: -i.quantity }] : []));
  sold.forEach((c) => ctx.touched.add(c.productId));
  const oversold = await moveStock(tx, sold, {
    type: "STOCK_OUT", note: `Sale ${reference}`, userId: auth.sub, operationId: opId, at,
  });
  await warnOversold(ctx, oversold);
  return {};
}

// --- Returns -------------------------------------------------------------------

const returnSchema = z.object({
  reference: z.string().max(60).optional(),
  customerName: z.string().max(200).optional(),
  method: z.enum(["Cash", "Mobile Money", "Card", "Store credit"]),
  items: z
    .array(
      z.object({
        productId: z.string().max(64).optional(),
        sku: z.string().max(120),
        name: z.string().min(1).max(300),
        quantity: z.number().int("Return whole items only.").positive(),
        unitPrice: z.number().min(0),
        unitCost: z.number().min(0),
        reason: z.string().max(40),
        restock: z.boolean(),
      })
    )
    .min(1)
    .max(500),
});

async function applyReturn(ctx: Ctx, r: z.infer<typeof returnSchema>): Promise<Outcome> {
  const { tx, auth, opId, at } = ctx;
  if (await tx.saleReturn.findUnique({ where: { id: opId }, select: { id: true } })) return {};
  const find = await productLookup(tx, auth.businessId, r.items);
  const items = r.items.map((i) => {
    const p = find(i);
    return { ...i, productId: p?.id, unitCost: p && Number(p.costPrice) > 0 ? Number(p.costPrice) : i.unitCost };
  });
  await tx.saleReturn.create({
    data: {
      id: opId,
      businessId: auth.businessId,
      recordedById: auth.sub,
      reference: r.reference || null,
      customerName: r.customerName || null,
      method: r.method,
      refundTotal: round2(items.reduce((a, i) => a + i.unitPrice * i.quantity, 0)),
      restockedCost: round2(items.reduce((a, i) => a + (i.restock ? i.unitCost * i.quantity : 0), 0)),
      items: items as unknown as Prisma.InputJsonValue,
      createdAt: at,
    },
  });
  const back = items.flatMap((i) => (i.restock && i.productId ? [{ productId: i.productId, delta: i.quantity }] : []));
  back.forEach((c) => ctx.touched.add(c.productId));
  await moveStock(tx, back, {
    type: "STOCK_IN", note: `Return${r.reference ? ` ${r.reference}` : ""}`, userId: auth.sub, operationId: opId, at,
  });
  return {};
}

// --- Expenses and payments -----------------------------------------------------

const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  description: z.string().trim().min(1).max(300),
  method: z.string().max(40),
  amount: z.number().positive(),
});

async function applyExpense({ tx, auth, opId, at }: Ctx, e: z.infer<typeof expenseSchema>): Promise<Outcome> {
  if (await tx.expense.findUnique({ where: { id: opId }, select: { id: true } })) return {};
  await tx.expense.create({
    data: { id: opId, businessId: auth.businessId, recordedById: auth.sub, ...e, amount: round2(e.amount), incurredAt: at },
  });
  return {};
}

const paymentSchema = z.object({
  type: z.enum(["CUSTOMER", "SUPPLIER"]),
  customerId: z.string().max(64).optional(),
  supplierId: z.string().max(64).optional(),
  purchaseOrderId: z.string().max(64).optional(),
  partyName: z.string().min(1).max(200),
  reference: z.string().max(60).optional(),
  method: z.string().max(40).optional(),
  amount: z.number().positive(),
});

/** Someone added at a till can turn out to be a customer the shop already had, under another id. */
async function mergedCustomer(tx: Tx, businessId: string, name: string) {
  const matches = await tx.customer.findMany({
    where: { businessId, name: { equals: name.trim(), mode: "insensitive" } }, select: { id: true }, take: 2,
  });
  if (matches.length !== 1) throw new Refused("That customer no longer exists.");
  return matches[0].id;
}

const statementSchema = z.object({ customerId: z.string().min(1).max(64), partyName: z.string().min(1).max(200) });

/** A receipt for an outstanding balance was printed: keep a copy of it in Documents. */
async function applyStatement({ tx, auth, opId, at }: Ctx, s: z.infer<typeof statementSchema>): Promise<Outcome> {
  const known = await tx.customer.findFirst({ where: { id: s.customerId, businessId: auth.businessId }, select: { id: true } });
  const customerId = known?.id ?? (await mergedCustomer(tx, auth.businessId, s.partyName));
  await saveBalanceReceipt(tx, { id: opId, businessId: auth.businessId, customerId, userId: auth.sub, userName: auth.name, at });
  return {};
}

/**
 * Money already handed over, like a sale, so it is never turned away. If the
 * customer turns out to owe less by then (someone else took a payment during the
 * same outage), the full amount is recorded and everyone is told about the extra.
 */
async function applyPayment({ tx, auth, opId, at }: Ctx, p: z.infer<typeof paymentSchema>): Promise<Outcome> {
  if (await tx.accountPayment.findUnique({ where: { id: opId }, select: { id: true } })) return {};
  const links: { customerId?: string; supplierId?: string; purchaseOrderId?: string } = {};
  const byName = { businessId: auth.businessId, name: { equals: p.partyName.trim(), mode: "insensitive" as const } };
  if (p.type === "CUSTOMER" && p.customerId) {
    let id = p.customerId;
    // Locked, so two payments arriving together each see the other.
    if (!(await lockCustomer(tx, auth.businessId, id))) {
      id = await mergedCustomer(tx, auth.businessId, p.partyName);
      await lockCustomer(tx, auth.businessId, id);
    }
    links.customerId = id;
    const [account] = await customerAccounts(auth.businessId, id, tx);
    const extra = round2(p.amount - account.creditBalance);
    if (extra > 0) {
      await tx.notification.create({
        data: {
          businessId: auth.businessId,
          type: "payment",
          title: `${p.partyName} has paid too much`.slice(0, 200),
          body: `${extra.toFixed(2)} more than they owed, on a payment ${auth.name} took offline. Give it back, or it comes off what they buy on credit next.`,
          href: `/customers?open=${id}`,
        },
      });
    }
  } else if (p.type === "SUPPLIER" && p.purchaseOrderId) {
    // The order may have been cancelled meanwhile. The money was still paid to that supplier.
    if (await lockOrder(tx, auth.businessId, p.purchaseOrderId)) {
      const order = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: p.purchaseOrderId } });
      links.purchaseOrderId = order.id;
      links.supplierId = order.supplierId;
      p = { ...p, reference: order.number };
      const extra = round2(p.amount - Math.max(0, Number(order.total) - (await paidOnOrder(tx, order.id))));
      if (extra > 0) {
        await tx.notification.create({
          data: {
            businessId: auth.businessId,
            type: "payment",
            title: `${order.number} was paid too much`,
            body: `${extra.toFixed(2)} more than was owed to ${p.partyName}, on a payment ${auth.name} made offline.`.slice(0, 500),
            href: "/suppliers",
          },
        });
      }
    } else {
      const supplier = p.supplierId
        ? await tx.supplier.findFirst({ where: { id: p.supplierId, businessId: auth.businessId }, select: { id: true } })
        : null;
      if (supplier) links.supplierId = supplier.id;
    }
  } else if (p.type === "CUSTOMER") {
    const matches = await tx.customer.findMany({ where: byName, select: { id: true }, take: 2 });
    if (matches.length === 1) links.customerId = matches[0].id;
  } else {
    const matches = await tx.supplier.findMany({ where: byName, select: { id: true }, take: 2 });
    if (matches.length === 1) {
      links.supplierId = matches[0].id;
      const order = p.reference
        ? await tx.purchaseOrder.findFirst({
            where: { businessId: auth.businessId, supplierId: matches[0].id, number: p.reference },
            select: { id: true },
          })
        : null;
      if (order) links.purchaseOrderId = order.id;
    }
  }
  await tx.accountPayment.create({
    data: {
      id: opId, businessId: auth.businessId, recordedById: auth.sub, type: p.type, partyName: p.partyName,
      reference: p.reference || null, method: p.method || null, amount: round2(p.amount), createdAt: at, ...links,
    },
  });
  return {};
}

// --- Products ------------------------------------------------------------------

const text = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null);
const money = z.number().min(0, "Prices can't be negative.").max(10_000_000).transform(round2);
const fieldSchemas = {
  name: z.string().trim().min(1, "The product needs a name.").max(200),
  sku: z.string().trim().min(1, "The product needs a SKU.").max(120),
  barcode: text(64),
  category: z.string().trim().min(1, "The product needs a category.").max(80),
  brand: text(120),
  subCategory: text(120),
  specifications: text(300),
  unitOfMeasure: text(60),
  packaging: text(60),
  costPrice: money,
  sellingPrice: money,
  reorderLevel: z.number().int("The reorder level must be a whole number.").min(0).max(1_000_000),
} satisfies Record<ProductField, z.ZodTypeAny>;

const wholeStock = z.number().int("Stock must be a whole number.").min(-1_000_000).max(1_000_000);

// A product added before the app had barcodes may still be waiting to send, without one.
const createSchema = z.object({ ...fieldSchemas, barcode: fieldSchemas.barcode.optional(), source: text(120).optional(), quantity: wholeStock });

async function categoryId(tx: Tx, businessId: string, name: string) {
  const c = await tx.category.upsert({
    where: { businessId_name: { businessId, name } },
    create: { businessId, name },
    update: {},
    select: { id: true },
  });
  return c.id;
}

/** One barcode means one product, or the till couldn't tell which was scanned. */
async function barcodeIsFree(tx: Tx, businessId: string, barcode: string, except?: string) {
  const other = await tx.product.findFirst({
    where: { businessId, barcode, isActive: true, ...(except ? { NOT: { id: except } } : {}) }, select: { name: true },
  });
  if (other) throw new Refused(`Barcode ${barcode} is already on ${other.name}.`);
}

async function applyProductCreate(ctx: Ctx, p: z.infer<typeof createSchema>): Promise<Outcome> {
  const { tx, auth, opId, at } = ctx;
  const { category, quantity, source, ...fields } = p;
  const taken = await tx.product.findUnique({
    where: { businessId_sku: { businessId: auth.businessId, sku: p.sku } },
    select: { id: true, name: true, isActive: true, quantity: true },
  });
  if (taken?.isActive) throw new Refused(`SKU ${p.sku} is already used by ${taken.name}.`);
  if (p.barcode) await barcodeIsFree(tx, auth.businessId, p.barcode, taken?.id);
  const data = { ...fields, categoryId: await categoryId(tx, auth.businessId, category), isActive: true };
  // Adding back a product that was deleted brings its record (and history) back.
  const row = taken
    ? await tx.product.update({ where: { id: taken.id }, data, select: { id: true } })
    : await tx.product.create({
        data: { id: opId, businessId: auth.businessId, source: source ?? "Manual entry", ...data },
        select: { id: true },
      });
  ctx.touched.add(row.id);
  await moveStock(tx, [{ productId: row.id, delta: quantity - (taken?.quantity ?? 0) }], {
    type: "ADJUSTMENT", note: "Product added", userId: auth.sub, operationId: opId, at,
  });
  return {};
}

const anyValue = z.union([z.string(), z.number(), z.null()]);
const updateSchema = z.object({
  productId: z.string().max(64),
  sku: z.string().max(120).optional(),
  changes: z.record(z.string(), z.object({ from: anyValue, to: anyValue })).default({}),
  // A corrected count travels as the difference, so sales made elsewhere still count.
  stock: z.object({ delta: wholeStock, counted: wholeStock }).optional(),
});

const same = (a: FieldValue, b: FieldValue) =>
  typeof a === "number" || typeof b === "number" ? round2(Number(a ?? 0)) === round2(Number(b ?? 0)) : (a || "") === (b || "");

/**
 * Edits merge field by field. Two people changing different fields both
 * succeed. If they changed the same field, the first one to reach the server
 * stays, and the other person is told so rather than silently overwritten.
 */
async function applyProductUpdate(ctx: Ctx, u: z.infer<typeof updateSchema>): Promise<Outcome> {
  const { tx, auth, opId, at } = ctx;
  const match = (await productLookup(tx, auth.businessId, [u]))(u);
  if (!match) throw new Refused("That product no longer exists.");
  await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${match.id} FOR UPDATE`;
  const p = await tx.product.findUniqueOrThrow({ where: { id: match.id }, include: { category: true } });
  if (!p.isActive) throw new Refused(`${p.name} was deleted by someone else.`);
  ctx.touched.add(p.id);

  const now: Record<ProductField, FieldValue> = {
    name: p.name, sku: p.sku, barcode: p.barcode, category: p.category?.name ?? "Misc", brand: p.brand, subCategory: p.subCategory,
    specifications: p.specifications, unitOfMeasure: p.unitOfMeasure, packaging: p.packaging,
    costPrice: Number(p.costPrice), sellingPrice: Number(p.sellingPrice), reorderLevel: p.reorderLevel,
  };
  const data: Record<string, unknown> = {};
  const conflicts: EditConflict[] = [];
  for (const [key, change] of Object.entries(u.changes)) {
    if (!(key in PRODUCT_FIELDS)) throw new Refused("Invalid product change");
    const field = key as ProductField;
    const parsed = fieldSchemas[field].safeParse(change.to);
    if (!parsed.success) throw new Refused(parsed.error.issues[0]?.message ?? "Invalid product change");
    const to = parsed.data as FieldValue;
    if (same(now[field], to)) continue;
    if (!same(now[field], change.from)) {
      conflicts.push({ product: p.name, field: PRODUCT_FIELDS[field], yours: String(to ?? "—"), kept: String(now[field] ?? "—") });
      continue;
    }
    if (field === "sku") {
      const clash = await tx.product.findUnique({
        where: { businessId_sku: { businessId: auth.businessId, sku: String(to) } }, select: { name: true },
      });
      if (clash) throw new Refused(`SKU ${to} is already used by ${clash.name}.`);
    }
    if (field === "barcode" && to) await barcodeIsFree(tx, auth.businessId, String(to), p.id);
    if (field === "category") data.categoryId = await categoryId(tx, auth.businessId, String(to));
    else data[field] = to;
  }
  if (Object.keys(data).length) await tx.product.update({ where: { id: p.id }, data });
  if (u.stock && u.stock.delta !== 0) {
    await moveStock(tx, [{ productId: p.id, delta: u.stock.delta }], {
      type: "ADJUSTMENT", note: `Stock corrected to ${u.stock.counted}`, userId: auth.sub, operationId: opId, at,
    });
  }
  return conflicts.length ? { conflicts } : {};
}

const deleteSchema = z.object({ productId: z.string().max(64), sku: z.string().max(120).optional() });

/** Hidden rather than erased: past sales, and sales still on their way, keep pointing at it. */
async function applyProductDelete(ctx: Ctx, d: z.infer<typeof deleteSchema>): Promise<Outcome> {
  const match = (await productLookup(ctx.tx, ctx.auth.businessId, [d]))(d);
  if (!match) return {}; // already gone
  await ctx.tx.product.update({ where: { id: match.id }, data: { isActive: false } });
  ctx.touched.add(match.id);
  return {};
}

// --- Applying ------------------------------------------------------------------

type Handler = { needs: (payload: unknown) => Permission; run: (ctx: Ctx, payload: unknown) => Promise<Outcome> };

function handler<S extends z.ZodTypeAny>(
  needs: Permission | ((payload: unknown) => Permission),
  schema: S,
  apply: (ctx: Ctx, payload: z.infer<S>) => Promise<Outcome>
): Handler {
  return {
    needs: typeof needs === "function" ? needs : () => needs,
    run: (ctx, payload) => {
      const parsed = schema.safeParse(payload);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new Refused(issue && issue.code !== "invalid_type" ? issue.message : "This record is incomplete.");
      }
      return apply(ctx, parsed.data);
    },
  };
}

async function applyOrder(ctx: Ctx, o: z.infer<typeof orderSchema>): Promise<Outcome> {
  await createOrder(ctx.tx, ctx.auth, ctx.opId, o, ctx.at, ctx.touched);
  return {};
}

/** Two people can mark the same delivery as received. The goods arrived once, so only the first adds stock. */
async function applyReceive(ctx: Ctx, r: z.infer<typeof receiveOpSchema>): Promise<Outcome> {
  await receiveOrder(ctx.tx, ctx.auth, r.orderId, r.date, ctx.at, ctx.touched);
  return {};
}
const receiveOpSchema = receiveSchema.extend({ orderId: z.string().min(8).max(64) });

const HANDLERS: Record<OpType, Handler> = {
  sale: handler("pos:use", saleSchema, applySale),
  return: handler("returns:use", returnSchema, applyReturn),
  expense: handler("finance:manage", expenseSchema, applyExpense),
  payment: handler(
    (p) => ((p as { type?: string } | null)?.type === "CUSTOMER" ? "customers:view" : "suppliers:view"),
    paymentSchema,
    applyPayment
  ),
  statement: handler("customers:view", statementSchema, applyStatement),
  "order.create": handler("suppliers:manage", orderSchema, applyOrder),
  "order.receive": handler("suppliers:manage", receiveOpSchema, applyReceive),
  "product.create": handler("inventory:manage", createSchema, applyProductCreate),
  "product.update": handler("inventory:manage", updateSchema, applyProductUpdate),
  "product.delete": handler("inventory:manage", deleteSchema, applyProductDelete),
};

export const opSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  type: z.enum(["sale", "return", "expense", "payment", "statement", "order.create", "order.receive", "product.create", "product.update", "product.delete"]),
  // Who made the change, when someone else is sending it from a shared computer.
  by: z.string().max(64).optional(),
  createdAt: z.string().datetime(),
  payload: z.unknown(),
});

/**
 * Apply one change. The change's id is written first, in the same transaction
 * as its effects: either both are saved or neither is. A second copy of the
 * same change waits for the first, finds the id taken, and does nothing.
 *
 * Throws only when the database can't do its job, meaning "try again later".
 */
export async function applyOperation(
  sender: TokenPayload,
  op: z.infer<typeof opSchema>,
  touched: Set<string>
): Promise<SyncResult> {
  // A cashier's sales can be waiting on a till after they have gone home. A manager
  // may send them; they are still recorded as that cashier's, under their role.
  let auth = sender;
  if (op.by && op.by !== sender.sub) {
    const maker = can(sender.role as Role, "inventory:manage")
      ? await prisma.user.findFirst({
          where: { id: op.by, businessId: sender.businessId },
          select: { id: true, name: true, role: true },
        })
      : null;
    // Not refused: it stays on the device for the person it belongs to.
    if (!maker) return { id: op.id, status: "failed", error: "Only the person who made this change, or a manager, can send it." };
    auth = { ...sender, sub: maker.id, name: maker.name, role: maker.role };
  }
  const h = HANDLERS[op.type];
  if (!can(auth.role as Role, h.needs(op.payload))) {
    return { id: op.id, status: "rejected", error: "Your role doesn't have access to this." };
  }
  for (let attempt = 1; ; attempt++) {
    const mine = new Set<string>();
    try {
      const outcome = await prisma.$transaction(
        async (tx) => {
          const at = recordedAt(op.createdAt);
          await tx.syncOperation.create({
            data: { id: op.id, businessId: auth.businessId, userId: sender.sub, type: op.type, recordedAt: at },
          });
          const result = await h.run({ tx, auth, opId: op.id, at, touched: mine }, op.payload);
          if (result.conflicts) {
            await tx.syncOperation.update({
              where: { id: op.id },
              data: { result: result as unknown as Prisma.InputJsonValue },
            });
          }
          return result;
        },
        { maxWait: 10_000, timeout: 20_000 }
      );
      mine.forEach((id) => touched.add(id));
      // Once the record is safe, keep its receipt. If that fails, Documents makes it later.
      if (op.type === "sale") {
        const { received } = op.payload as { received?: number };
        await quietly(saveSaleReceipt(auth.businessId, op.id, received));
      } else if (op.type === "payment") await quietly(savePaymentReceipt(auth.businessId, op.id));
      return { id: op.id, status: "applied", ...outcome };
    } catch (e) {
      if (e instanceof Refused) return { id: op.id, status: "rejected", error: e.message };
      const code = errorCode(e);
      if (code === "P2002") {
        const done = await prisma.syncOperation.findUnique({ where: { id: op.id } });
        if (done) {
          return done.businessId === auth.businessId
            ? { id: op.id, status: "duplicate", ...(done.result as Outcome) }
            : { id: op.id, status: "rejected", error: "This record can't be used." };
        }
      }
      // Lost a race with another device (same receipt number, or a deadlock): run it again.
      if ((code === "P2002" || code === "P2034") && attempt < 4) continue;
      throw e;
    }
  }
}

// --- Reading products ----------------------------------------------------------

export async function serverProducts(businessId: string, ids?: string[]): Promise<ServerProduct[]> {
  const rows = await prisma.product.findMany({
    where: { businessId, ...(ids ? { id: { in: ids } } : { isActive: true }) },
    include: { category: { select: { name: true } } },
    orderBy: [{ category: { name: "asc" } }, { name: "asc" }, { sku: "asc" }],
  });
  return rows.map((p) => ({
    id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, category: p.category?.name ?? "Misc",
    brand: p.brand, subCategory: p.subCategory, specifications: p.specifications,
    unitOfMeasure: p.unitOfMeasure, packaging: p.packaging, department: p.department, source: p.source,
    costPrice: Number(p.costPrice), sellingPrice: Number(p.sellingPrice),
    quantity: p.quantity, reorderLevel: p.reorderLevel, active: p.isActive,
  }));
}

/**
 * The separate addresses used before /api/sync (/api/sales, /api/expenses …).
 * A tab still running the older app keeps working, under exactly the same rules.
 */
export async function applyDirect(req: Request, type: OpType) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const body = await req.json().catch(() => null);
  const op = opSchema.safeParse({ id: body?.id, createdAt: body?.createdAt, type, payload: body });
  if (!op.success) return fail(400, "Invalid record");
  try {
    const r = await applyOperation(auth, op.data, new Set());
    if (r.status === "rejected") return fail(r.error?.startsWith("Your role") ? 403 : 400, r.error ?? "Invalid record");
    return NextResponse.json({ id: r.id }, { status: r.status === "applied" ? 201 : 200 });
  } catch (e) {
    return dbFail(e);
  }
}
