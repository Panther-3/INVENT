// Purchase orders: the same rules whether an order is placed online or arrives
// later from a device that was offline. Server-side only.
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import type { prisma } from "@/lib/prisma";
import type { OrderLine } from "@/lib/accounts";
import { round2 } from "@/lib/api";
import { Refused } from "@/lib/refused";
import { moveStock, productLookup } from "@/lib/stock-server";
import type { TokenPayload } from "@/lib/token";

type Tx = Prisma.TransactionClient;

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dates must be YYYY-MM-DD.");
/** A YYYY-MM-DD day as stored in a DATE column. */
const asDate = (v: string) => new Date(`${v}T00:00:00.000Z`);

export const orderSchema = z.object({
  supplierId: z.string().min(1, "Choose a supplier."),
  date: ymd,
  expectedDate: ymd.optional(),
  reference: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(500).optional(),
  received: z.boolean(),
  lines: z
    .array(
      z.object({
        productId: z.string().max(64).optional(),
        name: z.string().trim().min(1).max(200),
        quantity: z.number().int("Quantities must be whole numbers.").positive("Every quantity must be above 0."),
        unitCost: z.number().min(0, "Unit costs can't be negative."),
      })
    )
    .min(1, "Add at least one product.")
    .max(200),
  paidNow: z.object({ amount: z.number().positive(), method: z.string().max(40).optional() }).optional(),
});

export const receiveSchema = z.object({ date: ymd }); // the receiving user's own date

/** Lock one purchase order's row for the rest of the transaction. */
export async function lockOrder(tx: Tx, businessId: string, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "PurchaseOrder" WHERE "id" = ${id} AND "businessId" = ${businessId} FOR UPDATE`;
  return rows.length > 0;
}

export async function paidOnOrder(tx: Tx | typeof prisma, orderId: string) {
  const agg = await tx.accountPayment.aggregate({ where: { purchaseOrderId: orderId }, _sum: { amount: true } });
  return Number(agg._sum.amount ?? 0);
}

/** Put a received order's goods into stock; what we paid becomes each product's cost price. */
async function receiveLines(
  tx: Tx,
  auth: TokenPayload,
  order: { id: string; number: string; lines: unknown },
  at: Date,
  touched?: Set<string>
) {
  const lines = (order.lines as OrderLine[]) ?? [];
  const find = await productLookup(tx, auth.businessId, lines);
  const changes = lines.flatMap((l) => {
    const p = l.productId ? find(l) : null;
    return p ? [{ productId: p.id, delta: Math.round(l.quantity), costPrice: l.unitCost > 0 ? l.unitCost : undefined }] : [];
  });
  changes.forEach((c) => touched?.add(c.productId));
  await moveStock(tx, changes, {
    type: "STOCK_IN", note: `Received ${order.number}`, userId: auth.sub, operationId: order.id, at,
  });
}

/** Place an order, optionally received and part-paid on the spot. The same id is only ever placed once. */
export async function createOrder(
  tx: Tx,
  auth: TokenPayload,
  id: string,
  o: z.infer<typeof orderSchema>,
  at: Date,
  touched?: Set<string>
): Promise<{ id: string; number: string; total: number; created: boolean }> {
  const lines = o.lines.map((l) => ({ ...l, unitCost: round2(l.unitCost) }));
  const total = round2(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
  if (total <= 0) throw new Refused("The order total must be above zero.");
  // Allow a day's slack for time zones.
  const latest = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  if (o.date > latest) throw new Refused("The order date can't be in the future.");
  if (!o.received && o.expectedDate && o.expectedDate < o.date) throw new Refused("Expected delivery is before the order date.");
  const paid = o.paidNow ? round2(o.paidNow.amount) : 0;
  if (paid > total) throw new Refused("Paid now is more than the order total.");

  // One order number at a time per business: PO-1001, PO-1002, …
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"po:" + auth.businessId}))::text`;
  const existing = await tx.purchaseOrder.findUnique({ where: { id } });
  if (existing) {
    if (existing.businessId !== auth.businessId) throw new Refused("This order can't be used.");
    return { id, number: existing.number, total: Number(existing.total), created: false };
  }
  const supplier = await tx.supplier.findFirst({ where: { id: o.supplierId, businessId: auth.businessId } });
  if (!supplier) throw new Refused("That supplier no longer exists.");

  const numbers = await tx.purchaseOrder.findMany({ where: { businessId: auth.businessId }, select: { number: true } });
  const max = numbers.reduce((m, x) => Math.max(m, Number(/^PO-(\d+)$/.exec(x.number)?.[1] ?? 0)), 1000);
  const number = `PO-${max + 1}`;

  const order = await tx.purchaseOrder.create({
    data: {
      id,
      businessId: auth.businessId,
      supplierId: supplier.id,
      number,
      status: o.received ? "RECEIVED" : "ORDERED",
      orderDate: asDate(o.date),
      receivedDate: o.received ? asDate(o.date) : null,
      expectedDate: !o.received && o.expectedDate ? asDate(o.expectedDate) : null,
      reference: o.reference || null,
      notes: o.notes || null,
      lines,
      total,
      createdById: auth.sub,
      createdAt: at,
    },
  });
  if (o.received) await receiveLines(tx, auth, order, at, touched);
  if (paid > 0) {
    await tx.accountPayment.create({
      data: {
        businessId: auth.businessId,
        recordedById: auth.sub,
        type: "SUPPLIER",
        partyName: supplier.name,
        reference: number,
        method: o.paidNow?.method || null,
        amount: paid,
        supplierId: supplier.id,
        purchaseOrderId: id,
        createdAt: at,
      },
    });
  }
  return { id, number, total, created: true };
}

/** Mark an order's goods as received and put them into stock. Returns false if someone already had. */
export async function receiveOrder(
  tx: Tx,
  auth: TokenPayload,
  id: string,
  date: string,
  at: Date,
  touched?: Set<string>
): Promise<{ number: string; received: boolean }> {
  if (!(await lockOrder(tx, auth.businessId, id))) {
    throw new Refused("That order no longer exists. If the goods arrived, place a new order for them.");
  }
  const current = await tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
  if (current.status === "RECEIVED") return { number: current.number, received: false };
  const order = await tx.purchaseOrder.update({
    where: { id },
    data: { status: "RECEIVED", receivedDate: asDate(date), expectedDate: null },
  });
  await receiveLines(tx, auth, order, at, touched);
  return { number: order.number, received: true };
}
