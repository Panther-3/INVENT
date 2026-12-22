"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { useAuthStore } from "@/store/auth-store";
import { Button } from "@/components/ui/button";
import { canAccessPath, permissionForPath } from "@/lib/permissions";

/**
 * Client gate. Redirects to /login when there is no session, and blocks pages
 * the signed-in role isn't allowed to open (defence-in-depth alongside the
 * middleware cookie check and the server-side API role checks).
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // On a page refresh the first render still sees no user, although the saved
    // session is already loaded. Ask the store directly before redirecting.
    if (!useAuthStore.getState().user) {
      router.replace("/login");
    } else {
      setReady(true);
    }
  }, [user, router]);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">
        Loading workspace…
      </div>
    );
  }

  if (user && permissionForPath(pathname) && !canAccessPath(user.role, pathname)) {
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