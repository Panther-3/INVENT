"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth-store";
import type { DateRange } from "@/lib/date-range";
import type { FinanceData } from "@/lib/finance";
import { getJson } from "@/lib/http";

/** A sale as stored in the database (GET /api/sales). */
export interface DbSale {
  id: string;
  reference: string;
  dateTime: string;
  method: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  itemCount: number;
  lines: { name: string; quantity: number; unitPrice: number }[];
}

function useRangeQuery<T>(key: "finance" | "sales", range: DateRange, enabled: boolean) {
  const userId = useAuthStore((s) => s.user?.id);
  const from = range.start.toISOString();
  const to = range.end.toISOString();
  const tz = -range.start.getTimezoneOffset();
  return useQuery({
    queryKey: [key, userId, from, to],
    queryFn: () => getJson<T>(`/api/${key}?${new URLSearchParams({ from, to, tz: String(tz) })}`),
    enabled,
    staleTime: 0,
    refetchInterval: 30_000, // pick up sales made on other devices
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  });
}

export const useFinance = (range: DateRange, enabled = true) =>
  useRangeQuery<FinanceData>("finance", range, enabled);

export const useSales = (range: DateRange, enabled = true) =>
  useRangeQuery<{ sales: DbSale[] }>("sales", range, enabled);
