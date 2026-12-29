"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Product } from "@/types";
import type { FieldValue, ServerProduct } from "@/lib/sync";
import { queueItems, type QueueItem } from "@/lib/offline/queue";

/**
 * Products as this device should show them.
 *
 *   products = the server's last figures (base) + changes still waiting to be sent
 *
 * The device never stores a stock total of its own. When a waiting change is
 * confirmed, the server's new figure replaces the base and the change leaves the
 * queue in the same step, so nothing is counted twice.
 */
interface ProductsState {
  products: Product[];
  base: Product[];
  businessId: string | null;
  loaded: boolean; // there are figures to show (from the server, or saved from last time)
  setBase: (businessId: string, list: ServerProduct[]) => void;
  mergeBase: (list: ServerProduct[]) => void;
  rebuild: () => void;
}

const toProduct = ({ active: _active, ...p }: ServerProduct): Product => ({
  ...p,
  priced: p.sellingPrice > 0,
  stockKnown: true,
});

type Line = { productId?: string; sku?: string; quantity: number; restock?: boolean };
type Changes = Record<string, { to: FieldValue }>;

function withWaiting(base: Product[], items: QueueItem[]): Product[] {
  const waiting = items.filter((i) => !i.rejected && i.type !== "expense" && i.type !== "payment" && i.type !== "statement");
  if (waiting.length === 0) return base;
  let list = base.map((p) => ({ ...p }));
  const find = (r: { productId?: string; sku?: string }) =>
    list.find((p) => p.id === r.productId) ?? list.find((p) => p.sku === r.sku || p.sku === r.productId);

  for (const { id, type, payload } of waiting) {
    if (type === "sale" || type === "return") {
      for (const l of (payload.items as Line[]) ?? []) {
        const p = find(l);
        if (!p) continue;
        if (type === "sale") p.quantity -= l.quantity;
        else if (l.restock) p.quantity += l.quantity;
      }
    } else if (type === "order.create" || type === "order.receive") {
      if (type === "order.create" && !payload.received) continue;
      for (const l of (payload.lines as (Line & { unitCost: number })[]) ?? []) {
        const p = l.productId ? find(l) : undefined;
        if (!p) continue;
        p.quantity += l.quantity;
        if (l.unitCost > 0) p.costPrice = l.unitCost;
      }
    } else if (type === "product.create") {
      const p = { ...(payload as unknown as Product), id, priced: true, stockKnown: true };
      if (!list.some((x) => x.id === id || x.sku === p.sku)) list = [p, ...list];
    } else {
      const p = find(payload as { productId?: string; sku?: string });
      if (!p) continue;
      if (type === "product.delete") list = list.filter((x) => x !== p);
      else {
        const { changes = {}, stock } = payload as { changes?: Changes; stock?: { delta: number } };
        for (const [field, c] of Object.entries(changes)) (p as unknown as Record<string, FieldValue>)[field] = c.to;
        p.quantity += stock?.delta ?? 0;
      }
    }
  }
  return list;
}

export const useProductsStore = create<ProductsState>()(
  persist(
    (set) => ({
      products: [],
      base: [],
      businessId: null,
      loaded: false,
      setBase: (businessId, list) => {
        const base = list.map(toProduct);
        set({ base, businessId, loaded: true, products: withWaiting(base, queueItems()) });
      },
      mergeBase: (list) =>
        set((s) => {
          const fresh = new Map(list.map((p) => [p.id, p]));
          const kept = s.base.flatMap((p) => {
            const f = fresh.get(p.id);
            fresh.delete(p.id);
            return f ? (f.active ? [toProduct(f)] : []) : [p];
          });
          const base = [...[...fresh.values()].filter((p) => p.active).map(toProduct), ...kept];
          return { base, products: withWaiting(base, queueItems()) };
        }),
      rebuild: () => set((s) => ({ products: withWaiting(s.base, queueItems()) })),
    }),
    {
      // A new name on purpose: the old one ("businessflow-products") holds this
      // device's own edits until someone decides what to do with them.
      name: "businessflow-products-db",
      version: 1,
      partialize: (s) => ({ base: s.base, businessId: s.businessId }) as ProductsState,
      merge: (saved, current) => {
        const s = saved as Partial<ProductsState> | undefined;
        const base = s?.base ?? [];
        return {
          ...current,
          base,
          businessId: s?.businessId ?? null,
          loaded: base.length > 0,
          products: withWaiting(base, queueItems()),
        };
      },
    }
  )
);
