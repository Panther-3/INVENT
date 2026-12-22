"use client";

import { useQuery } from "@tanstack/react-query";
import type { DashboardData } from "@/lib/dashboard";
import { getJson } from "@/lib/http";
import { useAuthStore } from "@/store/auth-store";

export const dashboardQuery = (userId?: string) => ({
  // Under "finance" so that recording a sale, expense or payment refreshes it too.
  queryKey: ["finance", "dashboard", userId],
  queryFn: () => getJson<DashboardData>(`/api/dashboard?tz=${-new Date().getTimezoneOffset()}`),
});

export function useDashboard() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    ...dashboardQuery(userId),
    staleTime: 0,
    refetchInterval: 5_000, // pick up sales made on other devices
    refetchOnWindowFocus: true,
  });
}
