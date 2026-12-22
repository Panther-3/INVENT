"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLive } from "@/hooks/use-finance";
import { useUnsent } from "@/hooks/use-unsent";
import type { DateRange } from "@/lib/date-range";
import { getJson } from "@/lib/http";
import type { QueueItem } from "@/lib/offline/queue";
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

/** Earlier returns against the same receipt: from the server, and any still waiting here. */
export function useReturnsFor(reference: string, listed: ReturnRecord[]) {
  const userId = useAuthStore((s) => s.user?.id);
  const typed = reference.trim();
  const { data } = useQuery({
    queryKey: ["receipt-returns", typed.toUpperCase()],
    queryFn: () => load({ reference: typed }),
    enabled: !!userId && typed.length >= 4,
    staleTime: 0,
  });
  const found = new Map<string, ReturnRecord>();
  for (const r of [...listed, ...(data ?? [])]) if (sameReceipt(r.reference, typed)) found.set(r.id, r);
  return [...found.values()];
}
