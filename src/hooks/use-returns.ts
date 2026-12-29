"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCustomers } from "@/hooks/use-accounts";
import { useLive } from "@/hooks/use-finance";
import { useUnsent } from "@/hooks/use-unsent";
import type { DateRange } from "@/lib/date-range";
import { getJson } from "@/lib/http";
import { queueItems, type QueueItem } from "@/lib/offline/queue";
import { sameReceipt, type ReturnLine, type ReturnRecord } from "@/lib/returns";
import { useAuthStore } from "@/store/auth-store";

const load = (query: Record<string, string>) =>
  getJson<{ returns: ReturnRecord[] }>(`/api/returns?${new URLSearchParams(query)}`).then((d) => d.returns);

export const returnsQuery = (userId: string | undefined, range: DateRange) => {
  const from = range.start.toISOString();
  const to = range.end.toISOString();
  return {
    // Under "finance" so that it refreshes as soon as a return has been sent.
    queryKey: ["finance", "returns", userId, from, to],
    queryFn: () => load({ from, to }),
  };
};

const toReturn = ({ id, createdAt, userName, payload: p }: QueueItem): ReturnRecord => {
  const lines = (p.items as ReturnLine[]) ?? [];
  return {
    id,
    at: createdAt,
    reference: (p.reference as string) ?? null,
    customer: (p.customerName as string) ?? null,
    method: String(p.method ?? ""),
    recordedBy: userName ?? "",
    refundTotal: Math.round(lines.reduce((a, l) => a + l.quantity * l.unitPrice, 0) * 100) / 100,
    lines,
  };
};

/** The shop's returns in a period, plus any this device hasn't sent yet. */
export function useReturns(range: DateRange) {
  const userId = useAuthStore((s) => s.user?.id);
  const query = useQuery({ ...returnsQuery(userId, range), enabled: !!userId, ...useLive(), refetchInterval: 10_000 });
  const { data, dataUpdatedAt } = query;
  const { queue, justSent } = useUnsent(userId, dataUpdatedAt);

  const returns = useMemo(() => {
    if (!data) return undefined;
    const known = new Set(data.map((r) => r.id));
    const waitingIds = new Set(queue.map((i) => i.id));
    const extra = [...queue, ...justSent.map((x) => x.item)]
      .filter((i) => i.type === "return" && !known.has(i.id))
      .map(toReturn)
      .filter((r) => new Date(r.at) >= range.start && new Date(r.at) <= range.end);
    return [...extra, ...data]
      .sort((a, b) => b.at.localeCompare(a.at))
      .map((r) => ({ ...r, waiting: waitingIds.has(r.id) && !known.has(r.id) }));
  }, [data, queue, justSent, range]);

  return { ...query, returns };
}

/** The customer a receipt was sold to, and what they owe. */
export interface Buyer {
  id: string;
  name: string;
  owes: number;
}

/** What is known about a receipt: earlier returns against it, and who bought it if they have an account. */
export function useReceipt(reference: string, listed: ReturnRecord[]) {
  const userId = useAuthStore((s) => s.user?.id);
  const typed = reference.trim();
  const { data } = useQuery({
    queryKey: ["receipt-returns", typed.toUpperCase()],
    queryFn: () => getJson<{ returns: ReturnRecord[]; buyer: Buyer | null }>(`/api/returns?${new URLSearchParams({ reference: typed })}`),
    enabled: !!userId && typed.length >= 4,
    staleTime: 0,
  });
  const customers = useCustomers().data;
  const found = new Map<string, ReturnRecord>();
  for (const r of [...listed, ...(data?.returns ?? [])]) if (sameReceipt(r.reference, typed)) found.set(r.id, r);

  let buyer = data?.buyer ?? null;
  if (!buyer && typed) {
    // Sold on this till and not sent yet.
    const sold = queueItems().find((i) => i.type === "sale" && i.payload.customer && sameReceipt(String(i.payload.reference), typed));
    const c = sold?.payload.customer as { id: string; name: string } | undefined;
    if (c) buyer = { id: c.id, name: c.name, owes: 0 };
  }
  // The list also has this device's unsent changes in it.
  const account = buyer && customers?.find((c) => c.id === buyer!.id);
  if (buyer && account) buyer = { ...buyer, owes: account.creditBalance };
  return { earlier: [...found.values()], buyer };
}
