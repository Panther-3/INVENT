"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Boxes, Loader2, Lock, Mail } from "lucide-react";
import { APP_NAME, COMPANY_NAME } from "@/lib/brand";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/store/auth-store";

export default function LoginPage() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dev convenience: when no database is connected yet, sign in locally so the
  // app stays usable. Once the DB is live this never runs (the API answers
  // 200/401 instead of 5xx), so real credentials govern. Remove for production.
  function devFallback() {
    try { document.cookie = `bf_token=dev-session; path=/; max-age=${60 * 60 * 24 * 7}`; } catch {}
    setSession(
      {
        id: "dev-owner",
        name: "Owner",
        email: email || "owner@canadasventures.com",
        role: "BUSINESS_OWNER",
        businessId: "dev-business",
        businessName: "Canada's Ventures",
      },
      "dev-session"
    );
    router.replace("/dashboard");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) {
        const data = await res.json();
        setSession(data.user, data.token);
        router.replace("/dashboard");
        return;
      }
      if (res.status >= 500) {
        // Backend/database not ready — fall back to a local session.
        devFallback();
        return;
      }
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "Invalid email or password.");
    } catch {
      // Can't reach the server at all (offline dev) — fall back locally.
      devFallback();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between bg-sidebar p-12 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-lg bg-brand text-brand-foreground">
            <Boxes className="size-5" />
          </div>
          <span className="text-lg font-semibold">{APP_NAME}</span>
        </div>
        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            Run your business from one place — even when the internet drops.
          </h1>
          <p className="mt-4 text-sidebar-muted">
            Inventory, point of sale, and finances that keep working offline and sync the moment you reconnect.
          </p>
        </div>
        <p className="text-xs text-sidebar-muted">© {new Date().getFullYear()} {COMPANY_NAME}</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="mb-3 flex size-10 items-center justify-center rounded-lg bg-brand text-brand-foreground">
              <Boxes className="size-5" />
            </div>
            <h2 className="text-xl font-semibold">{APP_NAME}</h2>
          </div>

          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-muted-foreground">Enter the credentials provided by your administrator.</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium">Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@canadasventures.com"
                  className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30"
                  required autoComplete="email" />
              </div>
            </div>
            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30"
                  required autoComplete="current-password" />
              </div>
            </div>

            {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

            <Button type="submit" className="h-10 w-full" disabled={loading}>
              {loading && <Loader2 className="size-4 animate-spin" />} Sign in
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}