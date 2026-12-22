"use client";

import { useAuthStore } from "@/store/auth-store";

/**
 * Money records on their way to the database.
 *
 * Every sale, expense, refund and payment is written here first, then sent. If
 * the server or database can't be reached the record stays on this device and
 * is retried, so a sale is never lost. Each record carries its own id, which the
 * server stores once, so retrying can't count it twice.
 *
 * One localStorage key per record: two open tabs can't overwrite each other.
 */

const PREFIX = "bf-outbox:";
const CHANGED = "outbox:changed";
export const RECORDS_SAVED = "records:saved";

type Path = "/api/sales" | "/api/expenses" | "/api/returns" | "/api/payments";

export interface OutboxItem {
  id: string;
  path: Path;
  body: Record<string, unknown>;
  userId: string;
  createdAt: string;
  error?: string;
  rejected?: boolean; // the server refused it; retrying won't help
}

// crypto.randomUUID only exists on https/localhost; shop PCs may use a LAN address.
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function outboxItems(): OutboxItem[] {
  if (typeof window === "undefined") return [];
  const items: OutboxItem[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    try {
      items.push(JSON.parse(localStorage.getItem(key)!));
    } catch {
      /* unreadable entry: leave it in place rather than delete a record */
    }
  }
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

const save = (item: OutboxItem) => localStorage.setItem(PREFIX + item.id, JSON.stringify(item));
const announce = (name: string) => window.dispatchEvent(new Event(name));

/** Record a transaction. Returns immediately; saving happens in the background. */
export function record(path: Path, body: Record<string, unknown>) {
  const id = newId();
  const createdAt = new Date().toISOString();
  save({
    id,
    path,
    body: { ...body, id, createdAt },
    userId: useAuthStore.getState().user?.id ?? "",
    createdAt,
  });
  announce(CHANGED);
  void flushOutbox();
}

let running = false;
let again = false;

/** Send everything waiting for the signed-in user. */
export async function flushOutbox(retryRejected = false) {
  if (running) {
    again = true;
    return;
  }
  running = true;
  let saved = false;
  try {
    const userId = useAuthStore.getState().user?.id;
    if (!userId) return;
    for (const item of outboxItems()) {
      // The server records who made each sale, so another user's records wait for
      // them. Records made while no database was connected belong to nobody yet.
      if (item.userId !== userId && !item.userId.startsWith("dev-")) continue;
      if (item.rejected && !retryRejected) continue;
      let status = 0;
      let error = "Can't reach the server.";
      try {
        const res = await fetch(item.path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item.body),
        });
        status = res.status;
        if (res.ok) {
          localStorage.removeItem(PREFIX + item.id);
          saved = true;
          continue;
        }
        error = (await res.json().catch(() => null))?.error ?? `Server error ${status}.`;
      } catch {
        /* network error: keep and retry */
      }
      const rejected = status === 400 || status === 403 || status === 409;
      save({ ...item, error, rejected });
      if (!rejected) break; // server, database or session problem: the rest would fail too
    }
  } finally {
    running = false;
    announce(CHANGED);
    if (saved) announce(RECORDS_SAVED);
    if (again) {
      again = false;
      void flushOutbox();
    }
  }
}

export function onOutboxChange(fn: () => void) {
  window.addEventListener(CHANGED, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(CHANGED, fn);
    window.removeEventListener("storage", fn);
  };
}
