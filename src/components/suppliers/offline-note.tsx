"use client";

import { CloudOff } from "lucide-react";
import { useConnected } from "@/hooks/use-connected";

/** Shown in the supplier panels while the server can't be reached. */
export function OfflineNote() {
  if (useConnected()) return null;
  return (
    <p role="status" className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
      <CloudOff className="mt-0.5 size-4 shrink-0 text-warning" />
      Working offline. Orders, deliveries and payments are saved on this device and sent when the connection returns.
    </p>
  );
}
