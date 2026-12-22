"use client";

import { AlertTriangle, CloudOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConnected } from "@/hooks/use-connected";

/** Shown in place of figures while they load, or when they can't be read. Never shows made-up zeros. */
export function QueryState({ error, onRetry }: { error: Error | null; onRetry: () => void }) {
  const connected = useConnected();
  if (!connected) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-border py-16 text-center">
        <CloudOff className="size-6 text-muted-foreground" />
        <div>
          <p className="font-medium">Not saved on this device</p>
          <p className="mx-auto mt-1 max-w-md px-4 text-sm text-muted-foreground">
            These figures load when the connection returns.
          </p>
        </div>
      </div>
    );
  }
  if (!error) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading figures…
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-border py-16 text-center">
      <AlertTriangle className="size-6 text-warning" />
      <div>
        <p className="font-medium">Figures couldn&apos;t be loaded</p>
        <p className="mx-auto mt-1 max-w-md px-4 text-sm text-muted-foreground">{error.message}</p>
      </div>
      <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>
    </div>
  );
}
