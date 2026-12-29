"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { paidOf } from "@/hooks/use-my-sales";
import { useUnsent } from "@/hooks/use-unsent";
import { currentDashboard, type DashboardData, type UnsentSale } from "@/lib/dashboard";
import { toInputValue } from "@/lib/date-range";
import { getJson } from "@/lib/http";
import type { QueueItem } from "@/lib/offline/queue";
import { paidHow } from "@/lib/sales";
import { useAuthStore } from "@/store/auth-store";
import { useProductsStore } from "@/store/products-store";
import type { Product } from "@/types";

export const dashboardQuery = (userId?: string) => ({
  // Under "finance" so that recording a sale, expense or payment refreshes it too.
  queryKey: ["finance", "dashboard", userId],
  queryFn: () => getJson<DashboardData>(`/api/dashboard?tz=${-new Date().getTimezoneOffset()}`),
});

type Line = { productId?: string; sku?: string; quantity: number; unitPrice: number; unitCost?: number };

function toSale({ id, createdAt, payload, userName }: QueueItem, products: Product[], waiting: boolean): UnsentSale {
  const { total, paid } = paidOf(payload);
  const lines = (payload.items as Line[]) ?? [];
  return {
    id,
    reference: String(payload.reference ?? ""),
    soldBy: userName ?? "You",
    method: paidHow(String(payload.method ?? ""), total, paid),
    at: createdAt,
    day: toInputValue(new Date(createdAt)),
    total,
    revenue: total - Number(payload.tax ?? 0),
    cost: lines.reduce((a, l) => a + l.quantity * (l.unitCost ?? 0), 0),
    items: lines.map((l) => ({
      category: products.find((p) => p.id === l.productId || p.sku === l.sku)?.category || "Uncategorised",
      quantity: l.quantity,
      amount: l.quantity * l.unitPrice,
    })),
    waiting,
  };
}

/** The whole shop's figures from the database, plus sales this user made here that haven't been sent yet. */
export function useDashboard() {
  const userId = useAuthStore((s) => s.user?.id);
  const products = useProductsStore((s) => s.products);
  const query = useQuery({
    ...dashboardQuery(userId),
    staleTime: 0,
    refetchInterval: 5_000, // pick up sales made on other devices
    refetchOnWindowFocus: true,
  });
  const { queue, justSent } = useUnsent(userId, query.dataUpdatedAt);
  const today = toInputValue(new Date());
  const data = useMemo(() => {
    if (!query.data) return undefined;
    const sales = [
      ...queue.map((item) => ({ item, waiting: true })),
      ...justSent.map(({ item }) => ({ item, waiting: false })),
    ].filter(({ item }) => item.type === "sale");
    return currentDashboard(query.data, today, sales.map(({ item, waiting }) => toSale(item, products, waiting)));
  }, [query.data, queue, justSent, products, today]);
  return { ...query, data };
}
