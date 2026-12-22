"use client";

import { useEffect, useState } from "react";
import { Cloud, CloudOff, RefreshCw } from "lucide-react";
import { useOnline } from "@/hooks/use-online";
import { onQueueChange, queueItems } from "@/lib/offline/queue";
import { flushQueue, refreshProducts, useSyncStatus } from "@/lib/offline/sync";
import { cn } from "@/lib/utils";

/** What is really happening: is the server answering, and is anything still on this device only? */
export function SyncIndicator() {
  const online = useOnline();
  const reachable = useSyncStatus((s) => s.reachable);
  const syncing = useSyncStatus((s) => s.syncing);
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    const read = () => setWaiting(queueItems().length);
    read();
    return onQueueChange(read);
  }, []);

  const state = !online || !reachable ? "offline" : waiting > 0 ? "pending" : "synced";

  return (
    <button
      onClick={() => void flushQueue().then(refreshProducts)}
      disabled={syncing}
      className={cn(
        "flex items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
        state === "offline" && "border-destructive/30 bg-destructive/10 text-destructive",
        state === "pending" && "border-warning/30 bg-warning/10 text-warning",
        state === "synced" && "border-success/30 bg-success/10 text-success"
      )}
      title={
        state === "offline"
          ? "The server can't be reached. Sales are kept on this device and sent later."
          : "Click to sync now"
      }
    >
      {syncing ? (
        <RefreshCw className="size-3.5 animate-spin" />
      ) : state === "offline" ? (
        <CloudOff className="size-3.5" />
      ) : (
        <Cloud className="size-3.5" />
      )}
      {state === "offline" ? `Offline${waiting ? ` · ${waiting} waiting` : ""}` : state === "pending" ? `${waiting} waiting` : "Synced"}
    </button>
  );
}
