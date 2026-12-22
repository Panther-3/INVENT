"use client";

import { create } from "zustand";
import { MAX_OPS, type EditConflict, type OpType, type SyncResponse, type SyncResult } from "@/lib/sync";
import {
  announceQueue, discarded, isQueued, newId, queueItems, removeItem, saveItem, type QueueItem,
} from "@/lib/offline/queue";
import { sessionEnded } from "@/lib/session-client";
import { can } from "@/lib/permissions";
import type { SessionUser } from "@/types";
import { useAuthStore } from "@/store/auth-store";
import { useProductsStore } from "@/store/products-store";

/**
 * The sync engine.
 *
 *  1. Every change is saved on the device first, with its own id.
 *  2. It is sent to /api/sync, which checks it and applies it exactly once.
 *  3. Stock travels as amounts ("sold 2"), never as totals, so changes from
 *     several devices add up whatever order they arrive in.
 *  4. Anything that can't be sent stays here and is tried again.
 */

export const RECORDS_SAVED = "records:saved";
const NOTICES = "bf-sync-notices";

interface SyncStatus {
  reachable: boolean; // did the server and its database answer last time?
  contactAt: number; // when the server last answered, 0 if it hasn't yet
  syncing: boolean;
  notices: EditConflict[]; // edits that lost to someone else's, to show the user
  set: (p: Partial<Omit<SyncStatus, "set">>) => void;
}
const readNotices = (): EditConflict[] => {
  try {
    return typeof window === "undefined" ? [] : JSON.parse(localStorage.getItem(NOTICES) ?? "[]");
  } catch {
    return [];
  }
};
export const useSyncStatus = create<SyncStatus>()((set) => ({
  reachable: true,
  contactAt: 0,
  syncing: false,
  notices: readNotices(),
  set: (p) => set(p),
}));

const LAST_CONTACT = "bf-last-contact";
/** When the server last sent current figures to this device. */
export const lastContact = (): number | null => Number(localStorage.getItem(LAST_CONTACT)) || null;

function addNotices(more: EditConflict[]) {
  const notices = [...useSyncStatus.getState().notices, ...more].slice(-20);
  localStorage.setItem(NOTICES, JSON.stringify(notices));
  useSyncStatus.getState().set({ notices });
}
export function dismissNotices() {
  localStorage.removeItem(NOTICES);
  useSyncStatus.getState().set({ notices: [] });
}

// ---- Recording ----------------------------------------------------------------

export type RecordResult =
  | { status: "saved"; conflicts?: EditConflict[] }
  | { status: "waiting" } // safe on this device, will be sent later
  | { status: "rejected"; error: string };

export function enqueue(type: OpType, payload: Record<string, unknown>, id = newId()): string {
  const user = useAuthStore.getState().user;
  saveItem({ id, type, payload, createdAt: new Date().toISOString(), userId: user?.id ?? "", userName: user?.name });
  return id;
}

/**
 * Record a change that can't reach the server now, and send it when it can.
 * Throws if this device can't store it, so nobody is told it was saved.
 */
export function keepForLater(type: OpType, payload: Record<string, unknown>, id?: string): string {
  let saved: string;
  try {
    saved = enqueue(type, payload, id);
  } catch {
    throw new Error("This couldn't be saved: the browser's storage is full or blocked. Free some space and try again.");
  }
  queueChanged();
  void flushQueue();
  return saved;
}

/** Tell every screen the queue changed. Stock on screen updates at once. */
export function queueChanged() {
  useProductsStore.getState().rebuild();
  announceQueue();
}

/**
 * Record a change. It is safe on this device before this returns; await it to
 * learn whether the server took it. `keepRejected: false` is for forms that show
 * the reason themselves.
 */
export async function record(
  type: OpType,
  payload: Record<string, unknown>,
  { keepRejected = true } = {}
): Promise<RecordResult> {
  const id = enqueue(type, payload);
  queueChanged();
  const outcomes = await flushQueue();
  const done = outcomes.get(id);
  if (done?.status === "failed") return { status: "waiting" };
  if (done && done.status !== "rejected") return { status: "saved", conflicts: done.conflicts };
  if (done) {
    if (!keepRejected) discard(id);
    return { status: "rejected", error: done.error ?? "The server refused this change." };
  }
  // Another tab may have sent it while we waited.
  return { status: isQueued(id) ? "waiting" : "saved" };
}

export function discard(id: string) {
  discarded.add(id);
  removeItem(id);
  queueChanged();
}

// ---- Sending ------------------------------------------------------------------

/**
 * Changes made while no database was connected belong to nobody yet. Someone
 * else's wait for them, or for a manager to sign in on this device: a cashier who
 * has gone home must not hold up the sales they made. The server records each
 * change under the name of whoever made it.
 */
const canSend = (i: QueueItem, user: SessionUser) =>
  i.userId === user.id || i.userId.startsWith("dev-") || can(user.role, "inventory:manage");
const madeBy = (i: QueueItem, user: SessionUser) =>
  i.userId === user.id || i.userId.startsWith("dev-") ? undefined : i.userId;

let generation = 0; // goes up whenever the server confirms something
let running: Promise<Map<string, SyncResult>> | null = null;
let queued: Promise<Map<string, SyncResult>> | null = null;

/** Send everything waiting for the signed-in user, oldest first. */
export function flushQueue(retryRejected = false): Promise<Map<string, SyncResult>> {
  if (!running) {
    running = run(retryRejected).finally(() => (running = null));
    return running;
  }
  // One is under way and may have started before the newest change: go again after it.
  queued ??= running.then(() => {
    queued = null;
    return flushQueue(retryRejected);
  });
  return queued;
}

async function run(retryRejected: boolean) {
  const outcomes = new Map<string, SyncResult>();
  const user = useAuthStore.getState().user;
  const status = useSyncStatus.getState();
  if (!user) return outcomes;
  const todo = queueItems().filter((i) => canSend(i, user) && (retryRejected || !i.rejected));
  if (todo.length === 0) return outcomes;

  status.set({ syncing: true });
  let confirmed = false;
  try {
    for (let i = 0; i < todo.length; i += MAX_OPS) {
      const batch = todo.slice(i, i + MAX_OPS);
      const reply = await post(batch, user);
      if (typeof reply === "string") {
        // Nothing in this batch is known to be saved. Keep it all, with the reason.
        for (const item of batch) if (isQueued(item.id)) saveItem({ ...item, error: reply, rejected: false });
        break;
      }
      generation++;
      const conflicts: EditConflict[] = [];
      for (const r of reply.results) {
        const item = batch.find((b) => b.id === r.id);
        if (!item) continue;
        outcomes.set(r.id, r);
        if (r.status === "rejected") saveItem({ ...item, error: r.error, rejected: true });
        // Kept and tried again, without holding up the others.
        else if (r.status === "failed") saveItem({ ...item, error: r.error, rejected: false });
        else {
          removeItem(r.id);
          confirmed = true;
          if (r.conflicts) conflicts.push(...r.conflicts);
        }
      }
      // The new figures and the shorter queue take effect together.
      useProductsStore.getState().mergeBase(reply.products);
      if (conflicts.length) addNotices(conflicts);
      if (reply.results.length < batch.length) {
        status.set({ reachable: false });
        break;
      }
    }
  } finally {
    status.set({ syncing: false });
    queueChanged();
    if (confirmed) window.dispatchEvent(new Event(RECORDS_SAVED));
  }
  return outcomes;
}

/** The server's reply, or the reason there wasn't one. */
async function post(batch: QueueItem[], user: SessionUser): Promise<SyncResponse | string> {
  const status = useSyncStatus.getState();
  try {
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operations: batch.map((i) => ({ id: i.id, type: i.type, createdAt: i.createdAt, payload: i.payload, by: madeBy(i, user) })) }),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 401) sessionEnded();
    status.set({ reachable: res.status < 500 });
    const data = await res.json().catch(() => null);
    if (!res.ok) return data?.error ?? `Server error ${res.status}.`;
    return data as SyncResponse;
  } catch {
    status.set({ reachable: false });
    return "Can't reach the server.";
  }
}

// ---- Receiving ----------------------------------------------------------------

/** Fetch current prices and stock. */
export async function refreshProducts(): Promise<void> {
  const status = useSyncStatus.getState();
  for (let attempt = 0; attempt < 3; attempt++) {
    const startedAt = generation;
    try {
      const res = await fetch("/api/products", { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (res.status === 401) sessionEnded();
      status.set({ reachable: res.status < 500 });
      if (!res.ok) return;
      const data = await res.json();
      // Something was confirmed while this was on its way, so it may be older than
      // what we already have. Ask again.
      if (startedAt !== generation) continue;
      useProductsStore.getState().setBase(data.businessId, data.products);
      localStorage.setItem(LAST_CONTACT, String(Date.now()));
      status.set({ contactAt: Date.now() });
      return;
    } catch {
      status.set({ reachable: false });
      return;
    }
  }
}
