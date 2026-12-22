"use client";

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useUnsent } from "@/hooks/use-unsent";
import { useAuthStore } from "@/store/auth-store";
import { can } from "@/lib/permissions";
import { getJson } from "@/lib/http";
import type { QueueItem } from "@/lib/offline/queue";
import type { CustomerAccount, CustomerDetail, CustomerPayment, OrderLine, SuppliersData } from "@/lib/accounts";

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

/** What an order is called until the server gives it a number. */
export const NEW_ORDER = "New order";

/** Supplier figures with this device's unsent orders, deliveries and payments already in them. */
function withUnsent(data: SuppliersData, items: QueueItem[], waiting: Set<string>): SuppliersData {
  const mine = items.filter((i) => i.type.startsWith("order.") || (i.type === "payment" && i.payload.purchaseOrderId));
  if (mine.length === 0) return data;
  const cents = (n: number) => Math.round(n * 100) / 100;
  const suppliers = data.suppliers.map((s) => ({ ...s }));
  const orders = Object.fromEntries(Object.entries(data.orders).map(([k, v]) => [k, v.map((o) => ({ ...o }))]));
  const payments = Object.fromEntries(Object.entries(data.payments).map(([k, v]) => [k, [...v]]));
  const sentPayments = new Set(Object.values(data.payments).flat().map((p) => p.id));
  const owe = (id: string, by: number) => {
    const s = suppliers.find((x) => x.id === id);
    if (s) s.outstanding = Math.max(0, cents(s.outstanding + by));
    return s;
  };

  for (const { id, type, createdAt, payload } of [...mine].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (type === "order.create") {
      const o = payload as unknown as {
        supplierId: string; date: string; expectedDate?: string; reference?: string; notes?: string; received: boolean;
        lines: OrderLine[]; paidNow?: { amount: number; method?: string };
      };
      const list = (orders[o.supplierId] ??= []);
      if (list.some((x) => x.id === id)) continue;
      const total = cents(o.lines.reduce((a, l) => a + l.quantity * l.unitCost, 0));
      const paid = o.paidNow?.amount ?? 0;
      list.unshift({
        id, number: NEW_ORDER, date: o.date, status: o.received ? "Received" : "Ordered", lines: o.lines, total, paid,
        expectedDate: o.received ? undefined : o.expectedDate, receivedDate: o.received ? o.date : undefined,
        reference: o.reference, notes: o.notes, waiting: waiting.has(id),
      });
      if (paid > 0) {
        (payments[o.supplierId] ??= []).unshift({
          id: `${id}-paid`, date: createdAt, amount: paid, orderNumber: NEW_ORDER, method: o.paidNow?.method ?? null, waiting: waiting.has(id),
        });
      }
      const s = owe(o.supplierId, total - paid);
      if (s && (s.lastOrder === "—" || o.date > s.lastOrder)) s.lastOrder = o.date;
      continue;
    }
    const orderId = String(type === "payment" ? payload.purchaseOrderId : payload.orderId);
    const [supplierId, list] = Object.entries(orders).find(([, v]) => v.some((o) => o.id === orderId)) ?? [];
    const order = list?.find((o) => o.id === orderId);
    if (!order || !supplierId) continue;
    if (type === "order.receive") {
      if (order.status === "Received") continue;
      order.status = "Received";
      order.receivedDate = String(payload.date);
      order.expectedDate = undefined;
    } else {
      if (sentPayments.has(id)) continue;
      const amount = Number(payload.amount);
      order.paid = cents(order.paid + amount);
      (payments[supplierId] ??= []).unshift({
        id, date: createdAt, amount, orderNumber: order.number, method: (payload.method as string) ?? null, waiting: waiting.has(id),
      });
      owe(supplierId, -amount);
    }
    if (waiting.has(id)) order.waiting = true;
  }
  return { suppliers, orders, payments };
}

export function useSuppliersData() {
  const user = useAuthStore((s) => s.user);
  const query = useQuery({
    ...suppliersQuery(user?.id),
    enabled: can(user?.role, "suppliers:view"),
    ...LIVE,
  });
  const { queue, justSent } = useUnsent(user?.id, query.dataUpdatedAt);
  const data = useMemo(
    () => query.data && withUnsent(query.data, [...queue, ...justSent.map((x) => x.item)], new Set(queue.map((i) => i.id))),
    [query.data, queue, justSent]
  );
  return { ...query, data };
}

/** After a change, reload everything it can affect (balances feed Finance too). */
export function useRefreshAccounts() {
  const qc = useQueryClient();
  return () =>
    Promise.all(
      ["customers", "customer", "suppliers", "finance"].map((key) => qc.invalidateQueries({ queryKey: [key] }))
    );
}
