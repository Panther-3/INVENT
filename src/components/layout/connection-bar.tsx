"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CloudOff, RefreshCw, WifiOff } from "lucide-react";
import { useConnected } from "@/hooks/use-connected";
import { useOnline } from "@/hooks/use-online";
import { onQueueChange, queueItems } from "@/lib/offline/queue";
import { lastContact, useSyncStatus } from "@/lib/offline/sync";
import { isSalesperson } from "@/lib/roles";
import { cn, formatPastTime } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

const changes = (n: number) => `${n} ${n === 1 ? "change" : "changes"}`;

/**
 * Says how the app is working whenever it isn't the ordinary way:
 *   no internet, but the shop's server answers   everything is saved as usual
 *   the server doesn't answer                    work is saved on this device
 *   the connection has just come back            what was sent
 */
export function ConnectionBar() {
  const online = useOnline();
  const connected = useConnected();
  const contactAt = useSyncStatus((s) => s.contactAt);
  const user = useAuthStore((s) => s.user);
  const [waiting, setWaiting] = useState(0);
  const [back, setBack] = useState<{ sent: number } | null>(null);
  const [wentOffline, setWentOffline] = useState(0);
  const most = useRef<number | null>(null); // most changes waiting during this outage; null when there is none

  useEffect(() => {
    const read = () => setWaiting(queueItems().filter((i) => i.userId === user?.id && !i.rejected).length);
    read();
    return onQueueChange(read);
  }, [user?.id]);

  useEffect(() => {
    if (!online) setWentOffline(Date.now());
  }, [online]);

  // Only once the server has answered since the internet went: until then we don't know.
  const localOnly = !online && connected && wentOffline > 0 && contactAt >= wentOffline;
  const wasLocalOnly = useRef(false);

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
    if (localOnly) wasLocalOnly.current = true;
    else if (online && connected && wasLocalOnly.current) {
      wasLocalOnly.current = false;
      setBack({ sent: 0 });
    }
  }, [localOnly, online, connected]);

  useEffect(() => {
    if (!back) return;
    const timer = setTimeout(() => setBack(null), 8_000);
    return () => clearTimeout(timer);
  }, [back]);

  const sending = connected && most.current !== null && waiting > 0;
  if (connected && !back && !sending && !localOnly) return null;

  const at = lastContact();
  return (
    <div
      role="status"
      className={cn(
        // Above side panels, so it can be seen while recording a sale or a payment.
        "relative flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b px-4 py-2 text-sm print:hidden lg:z-[45] lg:px-6",
        connected ? "border-success/30 bg-[hsl(158_45%_93%)]" : "border-warning/40 bg-[hsl(38_90%_93%)]"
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
      ) : sending ? (
        <>
          <RefreshCw className="size-4 shrink-0 animate-spin text-success" />
          <span className="font-medium">Back online.</span>
          <span>Sending {changes(waiting)}…</span>
        </>
      ) : back ? (
        <>
          <CheckCircle2 className="size-4 shrink-0 text-success" />
          <span className="font-medium">Back online.</span>
          <span>{back.sent > 0 ? `${changes(back.sent)} sent. Everything is up to date.` : "Everything is up to date."}</span>
        </>
      ) : (
        <>
          <WifiOff className="size-4 shrink-0 text-success" />
          <span className="font-medium">No internet, and everything still works.</span>
          <span>Your shop&apos;s server is answering, so all changes are saved to the database as usual.</span>
        </>
      )}
    </div>
  );
}
