"use client";

import { useEffect } from "react";
import { useBusinessStore } from "@/store/business-store";
import { useAuthStore } from "@/store/auth-store";

/**
 * Loads the business profile from the database once per app load and populates
 * the business store so currency, name and logo reflect everywhere. Renders
 * nothing.
 */
export function BusinessBootstrap() {
  const setBusiness = useBusinessStore((s) => s.set);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/business");
        if (!res.ok) return;
        const { business } = await res.json();
        if (cancelled || !business) return;
        setBusiness({
          name: business.name ?? "",
          currency: business.currency ?? "GHS",
          logo: business.logoUrl ?? null,
          loaded: true,
        });
        // Keep the cached session name in step with the saved business name.
        const auth = useAuthStore.getState();
        if (auth.user && business.name && auth.user.businessName !== business.name) {
          auth.setSession({ ...auth.user, businessName: business.name }, auth.token ?? "");
        }
      } catch {
        /* offline or no backend — keep defaults */
      } finally {
        if (!cancelled) setBusiness({ loaded: true });
      }
    })();
    return () => { cancelled = true; };
  }, [setBusiness]);

  return null;
}