"use client";

import { useSyncStatus } from "@/lib/offline/sync";

/**
 * Does the shop's server answer? That is what matters, not whether there is
 * internet: with the server on this computer, everything works with Wi-Fi off.
 */
export function useConnected(): boolean {
  return useSyncStatus((s) => s.reachable);
}
