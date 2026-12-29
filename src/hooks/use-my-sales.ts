"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useUnsent } from "@/hooks/use-unsent";
import { toInputValue } from "@/lib/date-range";
import { getJson } from "@/lib/http";
import type { MySale, MySalesData } from "@/lib/my-sales";
import type { QueueItem } from "@/lib/offline/queue";
import { onCredit } from "@/lib/sales";
import { useAuthStore } from "@/store/auth-store";

export const mySalesQuery = (userId?: string) => ({
  // Under "finance" so that it refreshes as soon as a sale has been sent.
  queryKey: ["finance", "mine", userId],
  queryFn: () => getJson<MySalesData>(`/api/my-sales?tz=${-new Date().getTimezoneOffset()}`),
});

type Line = { quantity: number; unitPrice: number };
const cents = (n: number) => Math.round(n * 100) / 100;
const linesTotal = (p: Record<string, unknown>) =>
  ((p.items as Line[]) ?? []).reduce((a, l) => a + l.quantity * l.unitPrice, 0);

/** Total and paid part of a queued sale. */
export const paidOf = (p: Record<string, unknown>) => {
  const total = cents(linesTotal(p) - Number(p.discount ?? 0) + Number(p.tax ?? 0));
  return { total, paid: Math.min(total, Number(p.paid ?? total)) };
};

const toSale = ({ id, createdAt, payload: p }: QueueItem): MySale => ({
  id,
  at: createdAt,
  reference: String(p.reference ?? ""),
  method: String(p.method ?? ""),
  itemCount: ((p.items as Line[]) ?? []).reduce((a, l) => a + l.quantity, 0),
  ...paidOf(p),
});

/**
 * The signed-in cashier's takings: what the database has, plus what this device
 * hasn't sent yet, so the figures are right with or without a connection.
 */
export function useMySales() {
  const userId = useAuthStore((s) => s.user?.id);
  const query = useQuery({
    ...mySalesQuery(userId),
    enabled: !!userId,
    staleTime: 0,
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
  });
  const { data, dataUpdatedAt } = query;

  const { queue, justSent } = useUnsent(userId, dataUpdatedAt);

  const today = toInputValue(new Date());
  const figures = useMemo(() => {
    const isToday = (iso: string) => toInputValue(new Date(iso)) === today;
    const isThisMonth = (iso: string) => toInputValue(new Date(iso)).slice(0, 7) === today.slice(0, 7);
    // Saved figures may be from an earlier day or month.
    const sent = data?.day === today ? data : undefined;
    const month = data?.day.slice(0, 7) === today.slice(0, 7) ? data!.month : { amount: 0, count: 0 };

    const known = new Set(sent?.today.map((s) => s.id));
    const extra = [...queue, ...justSent.map((x) => x.item)].filter((i) => !known.has(i.id));
    const waiting = extra.filter((i) => i.type === "sale").map(toSale);
    const waitingIds = new Set(queue.map((i) => i.id));
    const sales = [...waiting.filter((s) => isToday(s.at)), ...(sent?.today ?? [])]
      .sort((a, b) => b.at.localeCompare(a.at))
      .map((s) => ({ ...s, waiting: waitingIds.has(s.id) && !known.has(s.id) }));

    const byMethod = new Map<string, number>([["Cash", 0], ["Mobile Money", 0], ["Card", 0]]);
    let credit = 0;
    for (const s of sales) {
      const paid = s.paid ?? s.total;
      if (paid > 0) byMethod.set(s.method ?? "—", (byMethod.get(s.method ?? "—") ?? 0) + paid);
      credit += onCredit(s.total, paid);
    }
    if (credit > 0) byMethod.set("On credit", credit);
    const cashIn = (type: QueueItem["type"], amount: (p: Record<string, unknown>) => number) =>
      extra
        .filter((i) => i.type === type && i.payload.method === "Cash" && isToday(i.createdAt))
        .reduce((a, i) => a + amount(i.payload), 0);
    const refunds = (sent?.cashRefunds ?? 0) + cashIn("return", linesTotal);
    const repayments =
      (sent?.cashRepayments ?? 0) + cashIn("payment", (p) => (p.type === "CUSTOMER" ? Number(p.amount) : 0));

    const monthWaiting = waiting.filter((s) => isThisMonth(s.at));
    return {
      sales,
      total: cents(sales.reduce((a, s) => a + s.total, 0)),
      month: {
        amount: cents(month.amount + monthWaiting.reduce((a, s) => a + s.total, 0)),
        count: month.count + monthWaiting.length,
      },
      byMethod: [...byMethod].map(([method, amount]) => ({ method, amount: cents(amount) })),
      cash: { sales: cents(byMethod.get("Cash") ?? 0), refunds, repayments, expected: cents((byMethod.get("Cash") ?? 0) - refunds + repayments) },
    };
  }, [data, queue, justSent, today]);

  return { ...query, figures };
}
