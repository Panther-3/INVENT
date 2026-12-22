"use client";

import { useOnline } from "@/hooks/use-online";
import { useSyncStatus } from "@/lib/offline/sync";

/** Is there a connection, and is the server behind it answering? */
export function useConnected(): boolean {
  const online = useOnline();
  const reachable = useSyncStatus((s) => s.reachable);
  return online && reachable;
}
