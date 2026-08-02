"use client";

import { getDB, type QueueItem, type SyncStatus } from "./db";

// ---------------------------------------------------------------------------
// Sync engine (starter implementation)
//
// This is a deliberate, honest stub of the hardest part of the system. It shows
// the shape of the queue-and-flush model. Before production you must replace the
// naive flush with a real conflict-resolution strategy — especially for stock
// counts, where last-write-wins can silently corrupt inventory. See README.
// ---------------------------------------------------------------------------

export async function enqueue(item: Omit<QueueItem, "attempts" | "state" | "createdAt">) {
  const db = getDB();
  await db.queue.put({ ...item, attempts: 0, state: "pending", createdAt: Date.now() });
}

export async function pendingCount(): Promise<number> {
  const db = getDB();
  return db.queue.where("state").anyOf("pending", "failed").count();
}

/**
 * Push every queued mutation to the server. Returns a summary.
 * Replace the fetch target with your real API + add server-side conflict checks.
 */
export async function flushQueue(): Promise<{ synced: number; failed: number }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }

  const db = getDB();
  const items = await db.queue.where("state").anyOf("pending", "failed").toArray();
  let synced = 0;
  let failed = 0;

  for (const item of items) {
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      });
      if (!res.ok) throw new Error(`Sync failed: ${res.status}`);
      await db.queue.delete(item.id);
      synced += 1;
    } catch {
      await db.queue.update(item.id, {
        attempts: item.attempts + 1,
        state: "failed" as SyncStatus,
      });
      failed += 1;
    }
  }

  return { synced, failed };
}

/** Wire up automatic flushing when the browser comes back online. */
export function registerSyncListeners() {
  if (typeof window === "undefined") return () => {};
  const handler = () => void flushQueue();
  window.addEventListener("online", handler);
  return () => window.removeEventListener("online", handler);
}
