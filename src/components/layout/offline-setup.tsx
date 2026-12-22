"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { saveApp } from "@/lib/offline/app-cache";
import { useSyncStatus } from "@/lib/offline/sync";
import { downloadForOffline, keepQueries } from "@/lib/offline/saved-queries";
import { useAuthStore } from "@/store/auth-store";

const REPEAT = 10 * 60_000;

/** Gets this device ready to work without a connection, and keeps it ready. Renders nothing. */
export function OfflineSetup() {
  const client = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  const role = useAuthStore((s) => s.user?.role);

  useEffect(() => (userId ? keepQueries(client, userId) : undefined), [client, userId]);

  useEffect(() => {
    const user = useAuthStore.getState().user;
    if (!userId || !role || !user) return;
    const prepare = () => {
      void saveApp(role);
      if (useSyncStatus.getState().reachable) void downloadForOffline(client, user);
    };
    const first = setTimeout(prepare, 1500); // let the page the user asked for load first
    const timer = setInterval(prepare, REPEAT);
    window.addEventListener("online", prepare);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("online", prepare);
    };
  }, [client, userId, role]);

  return null;
}
