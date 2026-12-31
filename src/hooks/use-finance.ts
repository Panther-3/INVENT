"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useConnected } from "@/hooks/use-connected";
import { useAuthStore } from "@/store/auth-store";
import type { DateRange } from "@/lib/date-range";
import type { FinanceData, FinanceTransaction } from "@/lib/finance";
import { getJson } from "@/lib/http";

/** A sale as stored in the database (GET /api/sales). */
export interface DbSale {
  id: string;
  reference: string;
  dateTime: string;
  method: string | null;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid?: number; // missing in figures saved by an older version: fully paid
  customer?: string | null;
  cashier?: string;
  itemCount: number;
  lines: { name: string; quantity: number; unitPrice: number }[];
}

function rangeQuery<T>(key: "finance" | "sales", userId: string | undefined, range: DateRange) {
  const from = range.start.toISOString();
  const to = range.end.toISOString();
  const tz = -range.start.getTimezoneOffset();
  return {
    queryKey: [key, userId, from, to],
    queryFn: () => getJson<T>(`/api/${key}?${new URLSearchParams({ from, to, tz: String(tz) })}`),
  };
}
export const financeQuery = (userId: string | undefined, range: DateRange) => rangeQuery<FinanceData>("finance", userId, range);
export const salesQuery = (userId: string | undefined, range: DateRange) => rangeQuery<{ sales: DbSale[] }>("sales", userId, range);

/** While a new period loads, the last one stays on screen, dimmed. Offline nothing will load, so it must not. */
export function useLive() {
  const connected = useConnected();
  return {
    staleTime: 0,
    refetchInterval: 30_000, // pick up sales made on other devices
    refetchOnWindowFocus: true,
    placeholderData: connected ? keepPreviousData : undefined,
  } as const;
}

export function useFinance(range: DateRange, enabled = true) {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({ ...financeQuery(userId, range), enabled, ...useLive() });
}

/** Transactions that match a search, when a period has more than the list holds. */
export function useFinanceSearch(range: DateRange, query: string, enabled: boolean) {
  const userId = useAuthStore((s) => s.user?.id);
  const params = { from: range.start.toISOString(), to: range.end.toISOString(), tz: String(-range.start.getTimezoneOffset()), q: query };
  return useQuery({
    queryKey: ["finance", "search", `for:${userId}`, params],
    queryFn: () => getJson<{ transactions: FinanceTransaction[] }>(`/api/finance?${new URLSearchParams(params)}`).then((d) => d.transactions),
    enabled: enabled && !!userId && query.trim().length >= 2,
    placeholderData: keepPreviousData,
  });
}

export function useSales(range: DateRange, enabled = true) {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({ ...salesQuery(userId, range), enabled, ...useLive() });
}
