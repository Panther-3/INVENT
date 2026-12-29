"use client";

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useUnsent } from "@/hooks/use-unsent";
import { useAuthStore } from "@/store/auth-store";
import { can } from "@/lib/permissions";
import { getJson } from "@/lib/http";
import type { QueueItem } from "@/lib/offline/queue";
import { paidOf } from "@/hooks/use-my-sales";
import { onCredit } from "@/lib/sales";
import {
  statementOf,
  type CustomerAccount,
  type CustomerDetail,
  type CustomerPayment,
  type CustomerPurchase,
  type OrderLine,
  type StatementLine,
  type SuppliersData,
} from "@/lib/accounts";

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

type PurchaseOf = CustomerPurchase & { customer: { id: string; name: string; phone?: string } };
interface Unsent {
  payments: PaymentOf[];
  sales: PurchaseOf[];
  returned: { customerId: string; amount: number; date: string }[];
}
const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Changes to customers' accounts made on this device that the figures read at `figuresAt` don't include yet. */
function useUnsentAccounts(figuresAt: number): Unsent {
  const user = useAuthStore((s) => s.user);
  const { queue, justSent } = useUnsent(user?.id, figuresAt);
  return useMemo(() => {
    const waiting = new Set(queue.map((i) => i.id));
    const items = [...queue, ...justSent.map((x) => x.item)];
    const payments = items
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
    const sales = items
      .filter((i) => i.type === "sale" && i.payload.customer)
      .map((i): PurchaseOf => {
        const p = i.payload;
        const lines = (p.items as PurchaseOf["lines"]).map(({ name, quantity, unitPrice }) => ({ name, quantity, unitPrice }));
        return {
          id: i.id,
          customer: p.customer as PurchaseOf["customer"],
          reference: String(p.reference),
          date: i.createdAt,
          items: lines.reduce((a, l) => a + l.quantity, 0),
          subtotal: cents(lines.reduce((a, l) => a + cents(l.quantity * l.unitPrice), 0)),
          discount: Number(p.discount ?? 0),
          tax: Number(p.tax ?? 0),
          ...paidOf(p),
          method: (p.method as string) ?? null,
          cashier: i.userName ?? "",
          lines,
          waiting: waiting.has(i.id),
        };
      });
    const returned = items
      .filter((i) => i.type === "return" && i.payload.method === "Store credit" && i.payload.customerId)
      .map((i) => ({
        customerId: String(i.payload.customerId),
        date: i.createdAt,
        amount: cents((i.payload.items as { quantity: number; unitPrice: number }[]).reduce((a, l) => a + l.quantity * l.unitPrice, 0)),
      }));
    return { payments, sales, returned };
  }, [queue, justSent]);
}

const forCustomer = (u: Unsent, id: string): Unsent => ({
  payments: u.payments.filter((p) => p.customerId === id),
  sales: u.sales.filter((s) => s.customer.id === id),
  returned: u.returned.filter((r) => r.customerId === id),
});

function withUnsentAccount(c: CustomerAccount, mine: Unsent): CustomerAccount {
  if (mine.payments.length + mine.sales.length + mine.returned.length === 0) return c;
  const paid = mine.payments.reduce((a, p) => a + p.amount, 0);
  const credit = mine.sales.reduce((a, s) => a + onCredit(s.total, s.paid), 0);
  const back = mine.returned.reduce((a, r) => a + r.amount, 0);
  const balance = cents((c.balance ?? c.creditBalance) + credit - paid - back);
  return {
    ...c,
    balance,
    creditBalance: Math.max(0, balance),
    collected: cents(c.collected + paid),
    totalSpent: cents(c.totalSpent + mine.sales.reduce((a, s) => a + s.total, 0)),
    orders: c.orders + mine.sales.length,
  };
}

const blank = (c: PurchaseOf["customer"]): CustomerAccount => ({
  id: c.id, name: c.name, phone: c.phone ?? "", email: "", totalSpent: 0, orders: 0, creditBalance: 0, balance: 0, collected: 0, waiting: true,
});

/** Customers and what they owe, including sales and payments still waiting on this device. */
export function useCustomers() {
  const user = useAuthStore((s) => s.user);
  const query = useQuery({
    ...customersQuery(user?.id),
    enabled: can(user?.role, "customers:view"),
    ...LIVE,
  });
  const unsent = useUnsentAccounts(query.dataUpdatedAt);
  const data = useMemo(() => {
    if (!query.data) return undefined;
    const known = new Set(query.data.map((c) => c.id));
    // People added at the till who haven't reached the server yet.
    const added = new Map(unsent.sales.filter((s) => !known.has(s.customer.id)).map((s) => [s.customer.id, blank(s.customer)]));
    const all = added.size ? [...query.data, ...added.values()].sort((a, b) => a.name.localeCompare(b.name)) : query.data;
    return all.map((c) => withUnsentAccount(c, forCustomer(unsent, c.id)));
  }, [query.data, unsent]);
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
  const unsent = useUnsentAccounts(detail ? query.dataUpdatedAt : all.dataUpdatedAt);

  const mine = forCustomer(unsent, id ?? "");
  const knownPayments = new Set(saved?.map((p) => p.id));
  mine.payments = mine.payments.filter((p) => !knownPayments.has(p.id));
  const knownSales = new Set(detail?.purchases.map((s) => s.id));
  mine.sales = mine.sales.filter((s) => !knownSales.has(s.id));

  const newest = <T extends { date: string }>(a: T[], b: T[] = []) => [...a, ...b].sort((x, y) => y.date.localeCompare(x.date));
  const added: StatementLine[] = newest([
    ...mine.sales.map((s) => ({ date: s.date, label: `Receipt ${s.reference}`, amount: onCredit(s.total, s.paid) })),
    ...mine.payments.map((p) => ({ date: p.date, label: p.method ? `Payment, ${p.method}` : "Payment", amount: -p.amount })),
    ...mine.returned.map((r) => ({ date: r.date, label: "Returned goods", amount: -r.amount })),
  ]).reverse().filter((l) => l.amount !== 0);

  return {
    customer: detail && withUnsentAccount(detail.customer, mine),
    payments: saved || mine.payments.length > 0 ? newest(mine.payments, saved) : undefined,
    purchases: detail || mine.sales.length > 0 ? newest<CustomerPurchase>(mine.sales, detail?.purchases) : undefined,
    /** Lines that add up to the balance, when this device has them. */
    statement: detail?.statement ? statementOf([...detail.statement, ...added]) : undefined,
    readAt: detail ? query.dataUpdatedAt : undefined,
    error: query.error,
  };
}

/** What an order is called until the server gives it a number. */
export const NEW_ORDER = "New order";

/** Supplier figures with this device's unsent orders, deliveries and payments already in them. */
function withUnsent(data: SuppliersData, items: QueueItem[], waiting: Set<string>): SuppliersData {
  const mine = items.filter((i) => i.type.startsWith("order.") || (i.type === "payment" && i.payload.purchaseOrderId));
  if (mine.length === 0) return data;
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
