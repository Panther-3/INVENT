"use client";

import { useProductsStore } from "@/store/products-store";
import type { OrderLine } from "@/lib/accounts";

/**
 * Bring a received order's goods into stock, and make what we paid each
 * product's cost price. Stock is still kept on this device.
 */
export function stockIn(lines: OrderLine[]) {
  const ps = useProductsStore.getState();
  for (const l of lines) {
    if (!l.productId) continue;
    const p = ps.products.find((x) => x.id === l.productId);
    if (!p) continue;
    ps.updateProduct(l.productId, {
      quantity: p.quantity + l.quantity,
      stockKnown: true,
      ...(l.unitCost > 0 ? { costPrice: l.unitCost } : {}),
    });
  }
}
