"use client";

import { create } from "zustand";
import { canAccessPath, ROUTE_PERMISSIONS } from "@/lib/permissions";
import type { Role } from "@/types";

/**
 * Can this device open the app with no connection?
 *   checking     not known yet
 *   saving       the app is being saved (seconds, the first time)
 *   ready        every page this user can open is saved
 *   unavailable  the browser doesn't allow it: the address must be https:// or localhost
 *   off          development mode (npm run dev), where files change all the time
 */
export type OfflineState = "checking" | "saving" | "ready" | "unavailable" | "off";
export const useOfflineState = create<{ state: OfflineState }>()(() => ({ state: "checking" }));
const set = (state: OfflineState) => useOfflineState.setState({ state });

export async function saveApp(role: Role) {
  if (!("serviceWorker" in navigator)) return set("unavailable");
  if (process.env.NODE_ENV !== "production") {
    // A copy saved by a real build would hide code changes.
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    for (const name of await caches.keys()) if (name.startsWith("cv-")) await caches.delete(name);
    return set("off");
  }
  try {
    await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch((e) => {
      if (navigator.serviceWorker.controller) return; // offline: the one already installed keeps working
      throw e;
    });
    const worker = (await navigator.serviceWorker.ready).active;
    if (!worker) return;
    // Ask the browser not to clear this device's data, waiting sales included, when disk space is low.
    void navigator.storage?.persist?.();
    const paths = ["/login", ...ROUTE_PERMISSIONS.map((r) => r.prefix).filter((p) => canAccessPath(role, p))];
    const channel = new MessageChannel();
    channel.port1.onmessage = (e: MessageEvent<{ missing: string[] }>) =>
      set(e.data.missing.length === 0 ? "ready" : "saving");
    worker.postMessage({ type: "save-pages", paths }, [channel.port2]);
  } catch {
    set("unavailable");
  }
}
