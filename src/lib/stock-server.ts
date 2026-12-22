// The only code that changes stock. Server-side only.
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

// The rule that keeps stock right: nobody ever sends a total. Every change is an
// amount added or taken away, applied by the database itself, so changes from
// any number of devices add up in any order.

export interface StockChange {
  productId: string;
  delta: number;
  costPrice?: number;
}

/** Add to / take from stock, writing one history line per product. */
export async function moveStock(
  tx: Tx,
  changes: StockChange[],
  info: { type: "STOCK_IN" | "STOCK_OUT" | "ADJUSTMENT"; note: string; userId: string; operationId: string; at: Date }
) {
  const byProduct = new Map<string, StockChange>();
  for (const c of changes) {
    const prev = byProduct.get(c.productId);
    byProduct.set(c.productId, { ...c, delta: (prev?.delta ?? 0) + c.delta, costPrice: c.costPrice ?? prev?.costPrice });
  }
  const oversold: { name: string; quantity: number }[] = [];
  // Always the same order, so two sales of the same products can't block each other.
  const ordered = [...byProduct.values()].sort((a, b) => (a.productId < b.productId ? -1 : 1));
  for (const c of ordered) {
    const p = await tx.product.update({
      where: { id: c.productId },
      data: { quantity: { increment: c.delta }, ...(c.costPrice ? { costPrice: c.costPrice } : {}) },
      select: { name: true, quantity: true },
    });
    if (p.quantity < 0 && p.quantity - c.delta >= 0) oversold.push(p);
  }
  await tx.inventoryMovement.createMany({
    data: ordered
      .filter((c) => c.delta !== 0)
      .map((c) => ({
        productId: c.productId,
        type: info.type,
        quantity: c.delta,
        note: info.note,
        userId: info.userId,
        operationId: info.operationId,
        createdAt: info.at,
      })),
  });
  return oversold;
}

/** Find products by id, or by SKU for records made before products had database ids. */
export async function productLookup(tx: Tx, businessId: string, refs: { productId?: string; sku?: string }[]) {
  const keys = [...new Set(refs.flatMap((r) => [r.productId, r.sku]).filter((k): k is string => !!k))];
  const found = await tx.product.findMany({
    where: { businessId, OR: [{ id: { in: keys } }, { sku: { in: keys } }] },
    select: { id: true, sku: true, costPrice: true },
  });
  const byId = new Map(found.map((p) => [p.id, p]));
  const bySku = new Map(found.map((p) => [p.sku, p]));
  return (r: { productId?: string; sku?: string }) =>
    (r.productId && (byId.get(r.productId) ?? bySku.get(r.productId))) || (r.sku && bySku.get(r.sku)) || null;
}
