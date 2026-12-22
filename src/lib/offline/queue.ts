"use client";

import type { OpType } from "@/lib/sync";

/**
 * Changes made on this device that the server hasn't confirmed yet.
 *
 * Each is written here before anything is sent, so closing the tab, losing the
 * network or a power cut never loses a sale. One localStorage key per change:
 * two open tabs can't overwrite each other.
 */
export interface QueueItem {
  id: string;
  type: OpType;
  payload: Record<string, unknown>;
  createdAt: string;
  userId: string;
  userName?: string;
  error?: string; // why the last attempt failed
  rejected?: boolean; // the server refused it; sending it again won't help by itself
}

const PREFIX = "bf-outbox:";
const CHANGED = "outbox:changed";

// Records queued by the previous version named an address instead of a type.
const OLD_PATHS: Record<string, OpType> = {
  "/api/sales": "sale",
  "/api/returns": "return",
  "/api/expenses": "expense",
  "/api/payments": "payment",
};

// crypto.randomUUID only exists on https/localhost; shop PCs may use a LAN address.
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function queueItems(): QueueItem[] {
  if (typeof window === "undefined") return [];
  const items: QueueItem[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    try {
      const raw = JSON.parse(localStorage.getItem(key)!);
      const type: OpType | undefined = raw.type ?? OLD_PATHS[raw.path];
      if (type && raw.id) items.push({ ...raw, type, payload: raw.payload ?? raw.body ?? {} });
    } catch {
      /* unreadable entry: leave it in place rather than delete a record */
    }
  }
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export const saveItem = (item: QueueItem) => localStorage.setItem(PREFIX + item.id, JSON.stringify(item));
export const removeItem = (id: string) => localStorage.removeItem(PREFIX + id);
export const isQueued = (id: string) => localStorage.getItem(PREFIX + id) !== null;

/** Changes the user threw away. They left the queue without being sent. */
export const discarded = new Set<string>();

export const announceQueue = () => window.dispatchEvent(new Event(CHANGED));

/** Runs `fn` when the queue changes here, or (otherTab = true) in another tab. */
export function onQueueChange(fn: (otherTab: boolean) => void) {
  const here = () => fn(false);
  const there = (e: StorageEvent) => {
    if (e.key?.startsWith(PREFIX)) fn(true);
  };
  window.addEventListener(CHANGED, here);
  window.addEventListener("storage", there);
  return () => {
    window.removeEventListener(CHANGED, here);
    window.removeEventListener("storage", there);
  };
}
