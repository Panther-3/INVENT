"use client";

import { newId } from "@/lib/offline/queue";
import { useAuthStore } from "@/store/auth-store";
import type { NotificationKind } from "@/store/notifications-store";

/** A notification for the whole business that hasn't reached the server yet. */
export interface WaitingNotice {
  id: string;
  userId: string;
  type: NotificationKind;
  title: string;
  body?: string;
  href?: string;
  createdAt: string;
}

const PREFIX = "bf-notice:";
export const NOTICES_CHANGED = "notifications:refresh";

export function waitingNotices(): WaitingNotice[] {
  if (typeof window === "undefined") return [];
  const list: WaitingNotice[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    try {
      list.push(JSON.parse(localStorage.getItem(key)!));
    } catch {
      /* unreadable: ignore */
    }
  }
  return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Tell every user of the business. Kept on this device and sent later if there is no connection. */
export function pushNotification(type: NotificationKind, title: string, body?: string, href?: string) {
  const userId = useAuthStore.getState().user?.id;
  if (!userId) return;
  const notice: WaitingNotice = { id: newId(), userId, type, title, body, href, createdAt: new Date().toISOString() };
  try {
    localStorage.setItem(PREFIX + notice.id, JSON.stringify(notice));
  } catch {
    return; // no space: the sale matters, the message about it doesn't
  }
  window.dispatchEvent(new Event(NOTICES_CHANGED));
  void sendNotices();
}

let sending = false;
/** Each has its own id, so one that is sent twice is still stored once. */
export async function sendNotices() {
  const userId = useAuthStore.getState().user?.id;
  if (sending || !userId) return;
  sending = true;
  let sent = false;
  try {
    for (const { userId: owner, ...notice } of waitingNotices()) {
      if (owner !== userId) continue;
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(notice),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok && res.status !== 400) break; // try again later
      localStorage.removeItem(PREFIX + notice.id);
      sent = true;
    }
  } catch {
    /* no connection */
  } finally {
    sending = false;
    if (sent) window.dispatchEvent(new Event(NOTICES_CHANGED));
  }
}
