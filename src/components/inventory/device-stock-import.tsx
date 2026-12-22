"use client";

import { useEffect, useState } from "react";
import { HardDriveUpload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { products as original } from "@/lib/mock-data";
import { enqueue, flushQueue, queueChanged } from "@/lib/offline/sync";
import { PRODUCT_FIELDS, type FieldValue, type ProductField } from "@/lib/sync";
import type { Product } from "@/types";

// Where each device used to keep its own copy of the products.
const OLD_KEY = "businessflow-products";

type Op = { type: "product.create" | "product.update" | "product.delete"; payload: Record<string, unknown> };

const whole = (n: unknown) => Math.round(Number(n) || 0);

/** What was changed on this device since the original list, as changes the server can merge. */
function deviceEdits(): Op[] {
  let mine: Product[];
  try {
    mine = JSON.parse(localStorage.getItem(OLD_KEY) ?? "null")?.state?.products;
  } catch {
    return [];
  }
  if (!Array.isArray(mine)) return [];
  const before = new Map(original.map((p) => [p.id, p]));
  const ops: Op[] = [];
  for (const p of mine) {
    const o = before.get(p.id);
    before.delete(p.id);
    if (!o) {
      const fields = Object.fromEntries((Object.keys(PRODUCT_FIELDS) as ProductField[]).map((k) => [k, p[k] ?? null]));
      ops.push({
        type: "product.create",
        payload: { ...fields, reorderLevel: whole(p.reorderLevel), quantity: whole(p.quantity), source: "Manual entry" },
      });
      continue;
    }
    const changes: Record<string, { from: FieldValue; to: FieldValue }> = {};
    for (const k of Object.keys(PRODUCT_FIELDS) as ProductField[]) {
      const from = (o[k] ?? null) as FieldValue;
      const to = (p[k] ?? null) as FieldValue;
      if ((from ?? "") !== (to ?? "")) changes[k] = { from, to: k === "reorderLevel" ? whole(to) : to };
    }
    const delta = whole(p.quantity) - o.quantity;
    if (Object.keys(changes).length || delta) {
      ops.push({
        type: "product.update",
        payload: { productId: o.id, sku: o.sku, name: p.name, changes, ...(delta ? { stock: { delta, counted: whole(p.quantity) } } : {}) },
      });
    }
  }
  for (const gone of before.values()) ops.push({ type: "product.delete", payload: { productId: gone.id, sku: gone.sku, name: gone.name } });
  return ops;
}

/**
 * Before stock was shared, edits made in Inventory stayed on one computer. This
 * offers to add them to the shared stock, once, on the computer that has them.
 */
export function DeviceStockImport() {
  const [ops, setOps] = useState<Op[]>([]);
  useEffect(() => setOps(deviceEdits()), []);
  if (ops.length === 0) return null;

  const count = (t: Op["type"]) => ops.filter((o) => o.type === t).length;
  const parts = [
    [count("product.update"), "changed product", "changed products"],
    [count("product.create"), "new product", "new products"],
    [count("product.delete"), "deleted product", "deleted products"],
  ].flatMap(([n, one, many]) => (n ? [`${n} ${n === 1 ? one : many}`] : []));

  function add() {
    // All of it is queued before the old copy goes, so none can be lost.
    ops.forEach((o) => enqueue(o.type, o.payload));
    localStorage.removeItem(OLD_KEY);
    setOps([]);
    queueChanged();
    void flushQueue();
  }
  function ignore() {
    if (!confirm("Remove the changes kept only on this computer? The shared stock stays as it is.")) return;
    localStorage.removeItem(OLD_KEY);
    setOps([]);
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-brand/30 bg-brand/5 px-4 py-3 text-sm">
      <HardDriveUpload className="size-5 shrink-0 text-brand" />
      <div className="min-w-[14rem] flex-1">
        <p className="font-medium">This computer has inventory changes nobody else can see</p>
        <p className="text-xs text-muted-foreground">
          {parts.join(", ")} from before stock was shared. Add them so every user sees them.
        </p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={ignore}>Discard</Button>
        <Button size="sm" onClick={add}>Add to shared stock</Button>
      </div>
    </div>
  );
}
