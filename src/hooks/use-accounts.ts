"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth-store";
import { can } from "@/lib/permissions";
import { getJson } from "@/lib/http";
import type { CustomerAccount, CustomerDetail, SuppliersData } from "@/lib/accounts";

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

export function useCustomers() {
  const user = useAuthStore((s) => s.user);
  return useQuery({
    ...customersQuery(user?.id),
    enabled: can(user?.role, "customers:view"),
    ...LIVE,
  });
}

export function useCustomer(id: string | null) {
  const user = useAuthStore((s) => s.user);
  return useQuery({
    queryKey: ["customer", user?.id, id],
    queryFn: () => getJson<CustomerDetail>(`/api/customers/${encodeURIComponent(id!)}`),
    enabled: !!id && can(user?.role, "customers:view"),
    ...LIVE,
  });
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
