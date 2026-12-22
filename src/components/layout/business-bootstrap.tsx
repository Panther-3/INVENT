"use client";

import { useEffect } from "react";
import { getSaved, setSaved } from "@/lib/offline/saved";
import { useBusinessStore } from "@/store/business-store";
import { useAuthStore } from "@/store/auth-store";

const REFRESH = 60_000;

/**
 * Loads the business profile from the database into the business store so
 * currency, name and logo reflect everywhere, and reads it again now and then so
 * a new logo reaches people who are already signed in. Renders nothing.
 */
export function BusinessBootstrap() {
  const setBusiness = useBusinessStore((s) => s.set);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const before = useBusinessStore.getState();
      if (before.loaded && document.visibilityState === "hidden") return;
      try {
        const res = await fetch("/api/business", { cache: "no-store" });
        if (!res.ok) return;
        const { business } = await res.json();
        if (cancelled || !business) return;
        // Changed in Settings while this was on its way: this answer is the older one.
        if (useBusinessStore.getState() !== before) return;
        setBusiness({
          name: business.name ?? "",
          currency: business.currency ?? "GHS",
          logo: business.logoUrl ?? null,
          loaded: true,
        });
        // Keep the cached session name in step with the saved business name.
        const auth = useAuthStore.getState();
        if (auth.user && business.name && auth.user.businessName !== business.name) {
          auth.setUser({ ...auth.user, businessName: business.name });
        }
      } catch {
        /* offline or no backend — keep defaults */
      } finally {
        if (!cancelled && !useBusinessStore.getState().loaded) setBusiness({ loaded: true });
      }
    };
    // The name, currency and logo from last time, for opening without a connection.
    // They go in before asking the server, so its answer always replaces them.
    void getSaved<{ name: string; currency: string; logo: string | null }>("business").then((saved) => {
      if (cancelled) return;
      if (saved && !useBusinessStore.getState().name) setBusiness(saved);
      void load();
    });
    // Whatever is shown, including a logo just uploaded, is what opens next time.
    const off = useBusinessStore.subscribe(({ name, currency, logo }) => {
      if (name && useAuthStore.getState().user) void setSaved("business", { name, currency, logo });
    });
    const timer = setInterval(load, REFRESH);
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      off();
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [setBusiness]);

  return null;
}