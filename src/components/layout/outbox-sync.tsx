"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CloudOff, X } from "lucide-react";
import { useConnected } from "@/hooks/use-connected";
import { can } from "@/lib/permissions";
import { useAuthStore } from "@/store/auth-store";
import { useProductsStore } from "@/store/products-store";
import { sendNotices } from "@/lib/notify";
import { onQueueChange, queueItems, type QueueItem } from "@/lib/offline/queue";
import {
  RECORDS_SAVED, discard, dismissNotices, flushQueue, refreshProducts, useSyncStatus,
} from "@/lib/offline/sync";

const LABEL: Record<QueueItem["type"], string> = {
  sale: "Sale", return: "Return", expense: "Expense", payment: "Payment", statement: "Balance receipt",
  "order.create": "Purchase order", "order.receive": "Delivery", "product.create": "New product", "product.update": "Product change", "product.delete": "Product removal",
};
const REFRESH = 20_000;
const RETRY = 3_000; // during an outage, so sales go out as soon as the server is back

/**
 * Keeps this device and the server in step: sends waiting changes, fetches
 * current stock, and shows anything that needs a person to decide.
 */
export function OutboxSync() {
  const client = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const userId = user?.id;
  const businessId = user?.businessId;
  const notices = useSyncStatus((s) => s.notices);
  const reachable = useSyncStatus((s) => s.reachable);
  const connected = useConnected();
  const [items, setItems] = useState<QueueItem[]>([]);

  const cycle = useCallback(async () => {
    await flushQueue();
    void sendNotices();
    await refreshProducts();
  }, []);

  useEffect(() => {
    if (!userId) return;
    // Another business's products must never show here, even for a moment.
    const store = useProductsStore.getState();
    if (store.businessId && businessId && store.businessId !== businessId) {
      useProductsStore.setState({ base: [], products: [], businessId: null, loaded: false });
    }
    const read = (otherTab?: boolean) => {
      setItems(queueItems());
      if (otherTab) {
        useProductsStore.getState().rebuild();
        void refreshProducts();
      }
    };
    const saved = () => {
      for (const key of ["finance", "sales", "customers", "customer", "suppliers", "documents"]) void client.invalidateQueries({ queryKey: [key] });
      // Read again even when no page is showing them, so they are saved on this
      // device in case the connection goes next.
      void client.refetchQueries({ queryKey: ["finance", "mine"], type: "inactive" });
    };
    const now = () => void cycle();
    read();
    now();
    const off = onQueueChange(read);
    const timer = setInterval(now, REFRESH);
    window.addEventListener("online", now);
    window.addEventListener("offline", now); // find out at once whether the server still answers
    window.addEventListener("focus", now);
    window.addEventListener(RECORDS_SAVED, saved);
    return () => {
      off();
      clearInterval(timer);
      window.removeEventListener("online", now);
      window.removeEventListener("offline", now);
      window.removeEventListener("focus", now);
      window.removeEventListener(RECORDS_SAVED, saved);
    };
  }, [client, userId, businessId, cycle]);

  useEffect(() => {
    if (reachable || !userId) return;
    const timer = setInterval(() => {
      if (!useSyncStatus.getState().syncing) void cycle();
    }, RETRY);
    return () => clearInterval(timer);
  }, [reachable, userId, cycle]);

  // The server is back: refresh whatever is on screen now, not at its next turn.
  const wasReachable = useRef(true);
  useEffect(() => {
    if (reachable && !wasReachable.current) void client.invalidateQueries();
    wasReachable.current = reachable;
  }, [reachable, client]);

  const refused = items.filter((i) => i.rejected);
  // During an outage everything waits, and the bar at the top says so.
  const stuck = connected ? items.filter((i) => i.error && !i.rejected) : [];
  const others = can(user?.role, "inventory:manage")
    ? [] // a manager sends them, so they are ordinary waiting changes
    : items.filter((i) => i.userId !== userId && !i.userId.startsWith("dev-"));
  if (refused.length + stuck.length + others.length + notices.length === 0) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-40 max-h-[60vh] w-[22rem] max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto rounded-lg border border-warning/40 bg-card p-3 text-sm shadow-lg print:hidden"
    >
      {stuck.length > 0 && (
        <div className="flex items-start gap-3">
          <CloudOff className="mt-0.5 size-4 shrink-0 text-warning" />
          <div>
            <p className="font-medium">
              {stuck.length === 1 ? "1 change is" : `${stuck.length} changes are`} waiting to be sent
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Kept safely on this device. {stuck[0].error}
            </p>
            <button onClick={() => void cycle()} className="mt-1.5 text-xs font-medium text-brand hover:underline">
              Try now
            </button>
          </div>
        </div>
      )}

      {others.length > 0 && (
        <div className="flex items-start gap-3">
          <CloudOff className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            <span className="font-medium">
              {others.length === 1 ? "1 change" : `${others.length} changes`} by {others[0].userName ?? "another user"}
            </span>{" "}
            <span className="text-muted-foreground">will be sent when they, or a manager, sign in on this device.</span>
          </p>
        </div>
      )}

      {refused.map((i) => (
        <div key={i.id} className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div>
            <p className="font-medium">
              {LABEL[i.type]} not accepted{typeof i.payload.name === "string" ? `: ${i.payload.name}` : ""}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">{i.error}</p>
            <div className="mt-1.5 flex gap-3 text-xs font-medium">
              <button onClick={() => void flushQueue(true)} className="text-brand hover:underline">Try again</button>
              {(i.type.startsWith("product.") || i.type.startsWith("order.")) && (
                <button onClick={() => discard(i.id)} className="text-muted-foreground hover:text-foreground">Discard</button>
              )}
            </div>
          </div>
        </div>
      ))}

      {notices.length > 0 && (
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Someone else changed this first</p>
            <ul className="mt-0.5 space-y-0.5 text-xs text-muted-foreground">
              {notices.map((n, k) => (
                <li key={k}>
                  {n.product}: {n.field} is {n.kept}. Your {n.yours} wasn&apos;t applied.
                </li>
              ))}
            </ul>
          </div>
          <button onClick={dismissNotices} aria-label="Dismiss" className="rounded p-0.5 text-muted-foreground hover:text-foreground">
            <X className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
