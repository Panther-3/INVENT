"use client";

import type { NotificationKind } from "@/store/notifications-store";

/**
 * Raise a notification for the whole business.
 *
 * Posts to /api/notifications so the event is stored once and every user's
 * notification center picks it up on its next fetch. On success we dispatch a
 * `notifications:refresh` event so the current user's bell updates immediately
 * instead of waiting for the next poll. Returns true when the server accepted it.
 */
export async function pushNotification(
  kind: NotificationKind,
  title: string,
  body?: string,
  href?: string,
): Promise<boolean> {
  try {
    const res = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: kind, title, body, href }),
    });
    if (res.ok && typeof window !== "undefined") {
      window.dispatchEvent(new Event("notifications:refresh"));
    }
    return res.ok;
  } catch {
    return false;
  }
}