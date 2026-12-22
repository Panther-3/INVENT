"use client";

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useUnsent } from "@/hooks/use-unsent";
import { useAuthStore } from "@/store/auth-store";
import { can } from "@/lib/permissions";
import { getJson } from "@/lib/http";
import type { CustomerAccount, CustomerDetail, CustomerPayment, SuppliersData } from "@/lib/accounts";

// Accounts are shared by every user, so keep them fresh: refetch every 20
// seconds and whenever the window regains focus.
const LIVE = { staleTime: 0, refetchInterval: 20_000, refetchOnWindowFocus: true } as const;

export const customersQuery = (userId?: string) => ({
  queryKey: ["customers", userId],
  queryFn: () => getJson<{ customers: CustomerAccount[] }>("/api/customers").then((d) => d.customers),
});
export const suppliersQuery = (userId?: string) => ({
  queryKey: ["suppliers", userId],
  queryFn: () => getJson<SuppliersData>("/api/suppliers"),
});

type PaymentOf = CustomerPayment & { customerId: string };
/** Every customer's latest payments, for looking them up offline. */
export const customerPaymentsQuery = (userId?: string) => ({
  queryKey: ["customer", userId, "all-payments"],
  queryFn: () => getJson<{ payments: PaymentOf[] }>("/api/customers/payments").then((d) => d.payments),
});

/** Customers' payments taken on this device that the figures read at `figuresAt` don't include yet. */
function useUnsentPayments(figuresAt: number): PaymentOf[] {
  const user = useAuthStore((s) => s.user);
  const { queue, justSent } = useUnsent(user?.id, figuresAt);
  return useMemo(() => {
    const waiting = new Set(queue.map((i) => i.id));
    return [...queue, ...justSent.map((x) => x.item)]
      .filter((i) => i.type === "payment" && i.payload.customerId)
      .map((i) => ({
        id: i.id,
        customerId: String(i.payload.customerId),
        date: i.createdAt,
        amount: Number(i.payload.amount),
        method: (i.payload.method as string) ?? null,
        recordedBy: i.userName ?? "",
        waiting: waiting.has(i.id),
      }));
  }, [queue, justSent]);
}

const afterPaying = (c: CustomerAccount, payments: PaymentOf[]): CustomerAccount => {
  const paid = payments.filter((p) => p.customerId === c.id).reduce((a, p) => a + p.amount, 0);
  if (paid === 0) return c;
  const cents = (n: number) => Math.round(n * 100) / 100;
  return { ...c, creditBalance: Math.max(0, cents(c.creditBalance - paid)), collected: cents(c.collected + paid) };
};

/** Customers and what they owe, with payments still waiting on this device already taken off. */
export function useCustomers() {
  const user = useAuthStore((s) => s.user);
  const query = useQuery({
    ...customersQuery(user?.id),
    enabled: can(user?.role, "customers:view"),
    ...LIVE,
  });
  const unsent = useUnsentPayments(query.dataUpdatedAt);
  const data = useMemo(() => query.data?.map((c) => afterPaying(c, unsent)), [query.data, unsent]);
  return { ...query, data };
}

/**
 * One customer's history. Offline, a customer nobody opened on this device still
 * has their payments, from the saved list of everyone's latest.
 */
export function useCustomer(id: string | null) {
  const user = useAuthStore((s) => s.user);
  const enabled = !!id && can(user?.role, "customers:view");
  const query = useQuery({
    queryKey: ["customer", user?.id, id],
    queryFn: () => getJson<CustomerDetail>(`/api/customers/${encodeURIComponent(id!)}`),
    enabled,
    ...LIVE,
  });
  const detail = query.data?.customer.id === id ? query.data : undefined;
  const all = useQuery({ ...customerPaymentsQuery(user?.id), enabled: enabled && !detail, staleTime: 0 });
  const saved = detail ? detail.payments : all.data?.filter((p) => p.customerId === id);
  const unsent = useUnsentPayments(detail ? query.dataUpdatedAt : all.dataUpdatedAt);

  const known = new Set(saved?.map((p) => p.id));
  const mine = unsent.filter((p) => p.customerId === id && !known.has(p.id));
  return {
    customer: detail && afterPaying(detail.customer, mine),
    payments: saved || mine.length > 0 ? [...mine, ...(saved ?? [])].sort((a, b) => b.date.localeCompare(a.date)) : undefined,
    purchases: detail?.purchases,
    error: query.error,
  };
}

export function useSuppliersData() {
  const user = useAuthStore((s) => s.user);
  return useQuery({
    ...suppliersQuery(user?.id),
    enabled: can(user?.role, "suppliers:view"),
    ...LIVE,
  });
}

/** After a change, reload everything it can affect (balances feed Finance too). */
export function useRefreshAccounts() {
  const qc = useQueryClient();
  return () =>
    Promise.all(
      ["customers", "customer", "suppliers", "finance"].map((key) => qc.invalidateQueries({ queryKey: [key] }))
    );
}
