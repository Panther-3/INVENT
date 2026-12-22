"use client";

import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { DEFAULT_FILTER, resolveRange } from "@/lib/date-range";
import { can } from "@/lib/permissions";
import { allSaved, deleteSaved, setSaved } from "@/lib/offline/saved";
import { useSyncStatus } from "@/lib/offline/sync";
import { useAuthStore } from "@/store/auth-store";
import { customerPaymentsQuery, customersQuery, suppliersQuery } from "@/hooks/use-accounts";
import { dashboardQuery } from "@/hooks/use-dashboard";
import { documentsQuery } from "@/hooks/use-documents";
import { financeQuery, salesQuery } from "@/hooks/use-finance";
import { mySalesQuery } from "@/hooks/use-my-sales";
import { returnsQuery } from "@/hooks/use-returns";
import { isSalesperson } from "@/lib/roles";
import type { SessionUser } from "@/types";

interface SavedQuery {
  id: string;
  key: QueryKey;
  data: unknown;
  at: number; // when the server gave these figures
}

const KEEP = 40 * 86_400_000;
const prefix = (userId: string) => `query:${userId}:`;

/** Put saved figures back, then keep saving whatever the server sends. Returns the stop function. */
export function keepQueries(client: QueryClient, userId: string): () => void {
  const start = prefix(userId);
  void allSaved<SavedQuery>(IDBKeyRange.bound(start, start + "\uffff")).then((list) => {
    for (const q of list ?? []) {
      if (Date.now() - q.at > KEEP) void deleteSaved(q.id);
      // Never put an old figure over a newer one that has just arrived.
      else if ((client.getQueryState(q.key)?.dataUpdatedAt ?? 0) < q.at) {
        client.setQueryData(q.key, q.data, { updatedAt: q.at });
      }
    }
  });

  return client.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success" || event.action.manual) return;
    const { queryKey, queryHash, state } = event.query;
    if (!queryKey.includes(userId) || useAuthStore.getState().user?.id !== userId) return;
    const id = start + queryHash;
    void setSaved(id, { id, key: queryKey, data: state.data, at: state.dataUpdatedAt } satisfies SavedQuery);
  });
}

/** Download what each page opens with, so it is there offline even if nobody opened that page. */
export async function downloadForOffline(client: QueryClient, user: SessionUser) {
  const staleTime = 10 * 60_000;
  const range = (preset: "today" | "week" | "month") => resolveRange({ ...DEFAULT_FILTER, preset });
  const jobs: (() => Promise<void>)[] = [];
  if (isSalesperson(user.role)) jobs.push(() => client.prefetchQuery({ ...mySalesQuery(user.id), staleTime: 0 }));
  if (can(user.role, "returns:use")) jobs.push(() => client.prefetchQuery({ ...returnsQuery(user.id, range("month")), staleTime }));
  if (can(user.role, "finance:view")) {
    jobs.push(() => client.prefetchQuery({ ...dashboardQuery(user.id), staleTime }));
    for (const p of ["month", "today", "week"] as const) {
      jobs.push(() => client.prefetchQuery({ ...financeQuery(user.id, range(p)), staleTime }));
      jobs.push(() => client.prefetchQuery({ ...salesQuery(user.id, range(p)), staleTime }));
    }
  }
  if (can(user.role, "customers:view")) {
    jobs.push(() => client.prefetchQuery({ ...customersQuery(user.id), staleTime }));
    jobs.push(() => client.prefetchQuery({ ...customerPaymentsQuery(user.id), staleTime }));
  }
  if (can(user.role, "suppliers:view")) jobs.push(() => client.prefetchQuery({ ...suppliersQuery(user.id), staleTime }));
  if (can(user.role, "documents:view")) jobs.push(() => client.prefetchQuery({ ...documentsQuery(user.id), staleTime }));
  for (const job of jobs) {
    if (!useSyncStatus.getState().reachable) return;
    await job(); // one at a time: the till comes first
  }
}
