"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CloudOff, RefreshCw } from "lucide-react";
import { useConnected } from "@/hooks/use-connected";
import { onQueueChange, queueItems } from "@/lib/offline/queue";
import { lastContact } from "@/lib/offline/sync";
import { isSalesperson } from "@/lib/roles";
import { cn, formatPastTime } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

/** Says plainly when the app is working without the server, and when everything has been sent again. */
export function ConnectionBar() {
  const connected = useConnected();
  const user = useAuthStore((s) => s.user);
  const [waiting, setWaiting] = useState(0);
  const [back, setBack] = useState<{ sent: number } | null>(null);
  const most = useRef<number | null>(null); // most changes waiting during this outage; null when there is none

  useEffect(() => {
    const read = () => setWaiting(queueItems().filter((i) => i.userId === user?.id && !i.rejected).length);
    read();
    return onQueueChange(read);
  }, [user?.id]);

  useEffect(() => {
    if (!connected) {
      most.current = Math.max(most.current ?? 0, waiting);
      setBack(null);
    } else if (most.current !== null && waiting === 0) {
      setBack({ sent: most.current });
      most.current = null;
    }
  }, [connected, waiting]);

  useEffect(() => {
    if (!back) return;
    const timer = setTimeout(() => setBack(null), 8_000);
    return () => clearTimeout(timer);
  }, [back]);

  const changes = (n: number) => `${n} ${n === 1 ? "change" : "changes"}`;
  if (connected && !back && !(most.current !== null && waiting > 0)) return null;

  const at = lastContact();
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b px-4 py-2 text-sm print:hidden lg:px-6",
        connected ? "border-success/30 bg-success/10" : "border-warning/40 bg-warning/10"
      )}
    >
      {!connected ? (
        <>
          <CloudOff className="size-4 shrink-0 text-warning" />
          <span className="font-medium">Working offline.</span>
          <span>
            {waiting > 0
              ? `${changes(waiting)} saved on this device, to be sent when the connection returns.`
              : isSalesperson(user?.role)
                ? "You can keep selling. Sales are saved on this device and sent when the connection returns."
                : "You're seeing the last figures saved on this device."}
          </span>
          {at && <span className="text-muted-foreground">Figures are from {formatPastTime(at)}.</span>}
        </>
      ) : back ? (
        <>
          <CheckCircle2 className="size-4 shrink-0 text-success" />
          <span className="font-medium">Back online.</span>
          <span>{back.sent > 0 ? `${changes(back.sent)} sent. Everything is up to date.` : "Everything is up to date."}</span>
        </>
      ) : (
        <>
          <RefreshCw className="size-4 shrink-0 animate-spin text-success" />
          <span className="font-medium">Back online.</span>
          <span>Sending {changes(waiting)}…</span>
        </>
      )}
    </div>
  );
}
