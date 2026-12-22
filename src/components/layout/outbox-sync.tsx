"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CloudOff } from "lucide-react";
import { useAuthStore } from "@/store/auth-store";
import { flushOutbox, onOutboxChange, outboxItems, RECORDS_SAVED, type OutboxItem } from "@/lib/outbox";

/** Sends waiting records in the background and says so when some can't be saved. */
export function OutboxSync() {
  const client = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  const [stuck, setStuck] = useState<OutboxItem[]>([]);

  useEffect(() => {
    const read = () => setStuck(outboxItems().filter((i) => i.error));
    const retry = () => void flushOutbox();
    // Finance and Reports pick up newly saved records straight away.
    const refresh = () => {
      void client.invalidateQueries({ queryKey: ["finance"] });
      void client.invalidateQueries({ queryKey: ["sales"] });
    };
    read();
    retry();
    const off = onOutboxChange(read);
    const timer = setInterval(retry, 30_000);
    window.addEventListener("online", retry);
    window.addEventListener(RECORDS_SAVED, refresh);
    return () => {
      off();
      clearInterval(timer);
      window.removeEventListener("online", retry);
      window.removeEventListener(RECORDS_SAVED, refresh);
    };
  }, [client, userId]);

  if (stuck.length === 0) return null;
  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-40 flex max-w-sm items-start gap-3 rounded-lg border border-warning/40 bg-card p-3 text-sm shadow-lg print:hidden"
    >
      <CloudOff className="mt-0.5 size-4 shrink-0 text-warning" />
      <div>
        <p className="font-medium">
          {stuck.length === 1 ? "1 record isn't" : `${stuck.length} records aren't`} in the database yet
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">Kept safely on this device. {stuck[0].error}</p>
        <button onClick={() => void flushOutbox(true)} className="mt-1.5 text-xs font-medium text-brand hover:underline">
          Try again
        </button>
      </div>
    </div>
  );
}
