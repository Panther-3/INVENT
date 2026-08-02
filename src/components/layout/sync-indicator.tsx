"use client";

import { useEffect, useState } from "react";
import { Cloud, CloudOff, RefreshCw } from "lucide-react";
import { useOnline } from "@/hooks/use-online";
import { pendingCount, flushQueue, registerSyncListeners } from "@/lib/offline/sync";
import { cn } from "@/lib/utils";

export function SyncIndicator() {
  const online = useOnline();
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = () => pendingCount().then((n) => active && setPending(n)).catch(() => {});
    refresh();
    const unregister = registerSyncListeners();
    const interval = setInterval(refresh, 5000);
    return () => {
      active = false;
      clearInterval(interval);
      unregister();
    };
  }, []);

  async function handleSync() {
    setSyncing(true);
    await flushQueue().catch(() => {});
    setPending(await pendingCount().catch(() => 0));
    setSyncing(false);
  }

  const state = !online ? "offline" : pending > 0 ? "pending" : "synced";

  return (
    <button
      onClick={handleSync}
      disabled={syncing || !online}
      className={cn(
        "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
        state === "offline" && "border-destructive/30 bg-destructive/10 text-destructive",
        state === "pending" && "border-warning/30 bg-warning/10 text-warning",
        state === "synced" && "border-success/30 bg-success/10 text-success"
      )}
      title={state === "offline" ? "You are offline" : "Click to sync now"}
    >
      {state === "offline" ? (
        <CloudOff className="size-3.5" />
      ) : syncing ? (
        <RefreshCw className="size-3.5 animate-spin" />
      ) : (
        <Cloud className="size-3.5" />
      )}
      {state === "offline" ? "Offline" : state === "pending" ? `${pending} pending` : "Synced"}
    </button>
  );
}
