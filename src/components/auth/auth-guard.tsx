"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { CloudOff, ShieldAlert } from "lucide-react";
import { useAuthStore } from "@/store/auth-store";
import { Button } from "@/components/ui/button";
import { canAccessPath, permissionForPath } from "@/lib/permissions";
import { checkSession, onSessionEnded, type SessionCheck } from "@/lib/session-client";

const RECHECK = 60_000;

/**
 * Shows the app only after the server has confirmed who is signed in, and asks
 * again every minute, on returning to the tab, and whenever a request is
 * refused. A deactivated user or changed role is picked up without a reload.
 *
 * If the server can't be reached, whoever it last confirmed on this device can
 * carry on (that's what lets the till keep selling). Nothing they do counts
 * until the server has checked it.
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const [check, setCheck] = useState<SessionCheck | "checking">("checking");

  const verify = useCallback(async () => {
    const result = await checkSession();
    setCheck(result);
    if (result === "signed-out") router.replace("/login");
  }, [router]);

  useEffect(() => {
    void verify();
    // A dead connection can take a long time to fail. Don't keep the till waiting for it.
    const slow = setTimeout(() => setCheck((c) => (c === "checking" ? "unreachable" : c)), navigator.onLine ? 3_000 : 500);
    const timer = setInterval(verify, RECHECK);
    const onFocus = () => void verify();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    const off = onSessionEnded(onFocus);
    return () => {
      clearTimeout(slow);
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      off();
    };
  }, [verify]);

  if (check === "unreachable" && !user) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <CloudOff className="size-8 text-warning" />
        <div>
          <h1 className="text-lg font-semibold">Can&apos;t reach the server</h1>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Check that the app&apos;s server and database are running, then try again.
          </p>
        </div>
        <Button onClick={() => { setCheck("checking"); void verify(); }}>Try again</Button>
      </div>
    );
  }

  if (check === "checking" || check === "signed-out" || !user) {
    return (
      <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">
        Loading workspace…
      </div>
    );
  }

  if (permissionForPath(pathname) && !canAccessPath(user.role, pathname)) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <ShieldAlert className="size-7" />
        </div>
        <div>
          <h1 className="text-lg font-semibold">You don&apos;t have access to this page</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your role ({user.role.toLowerCase().replace("_", " ")}) can&apos;t open this section. Ask an
            administrator if you need access.
          </p>
        </div>
        <Button onClick={() => router.replace("/dashboard")}>Back to dashboard</Button>
      </div>
    );
  }

  return <>{children}</>;
}
