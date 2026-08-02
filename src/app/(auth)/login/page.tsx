"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Boxes, Loader2, Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/store/auth-store";
import type { Role } from "@/types";

const DEMO_ROLES: { role: Role; label: string }[] = [
  { role: "BUSINESS_OWNER", label: "Business Owner" },
  { role: "MANAGER", label: "Manager" },
  { role: "CASHIER", label: "Cashier" },
  { role: "ACCOUNTANT", label: "Accountant" },
];

export default function LoginPage() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [email, setEmail] = useState("owner@demo.shop");
  const [password, setPassword] = useState("demo1234");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function enter(role: Role, name: string, mail: string) {
    setSession(
      {
        id: "demo-user",
        name,
        email: mail,
        role,
        businessId: "demo-business",
        businessName: "Demo Shop",
      },
      "demo-token"
    );
    router.replace("/dashboard");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      // Real path: hit the API. In the starter this route returns 501 until a
      // database + users exist, so we fall back to a demo session below.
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
      // Fallback so the starter is usable with no backend.
      enter("BUSINESS_OWNER", "Demo Owner", email);
    } catch {
      enter("BUSINESS_OWNER", "Demo Owner", email);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between bg-sidebar p-12 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-lg bg-brand text-brand-foreground">
            <Boxes className="size-5" />
          </div>
          <span className="text-lg font-semibold">BusinessFlow</span>
        </div>

        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            Run your business from one place — even when the internet drops.
          </h1>
          <p className="mt-4 text-sidebar-muted">
            Inventory, point of sale, and finances that keep working offline and sync the moment
            you reconnect.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-2xl font-semibold text-brand">100%</p>
              <p className="text-sidebar-muted">Offline-ready</p>
            </div>
            <div>
              <p className="text-2xl font-semibold text-brand">5</p>
              <p className="text-sidebar-muted">User roles</p>
            </div>
            <div>
              <p className="text-2xl font-semibold text-brand">Real-time</p>
              <p className="text-sidebar-muted">Sync status</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-sidebar-muted">© {new Date().getFullYear()} BusinessFlow ERP</p>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="mb-3 flex size-10 items-center justify-center rounded-lg bg-brand text-brand-foreground">
              <Boxes className="size-5" />
            </div>
            <h2 className="text-xl font-semibold">BusinessFlow</h2>
          </div>

          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Welcome back. Enter your details to continue.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30"
                  required
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="text-sm font-medium">
                  Password
                </label>
                <button type="button" className="text-xs text-brand hover:underline">
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30"
                  required
                />
              </div>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button type="submit" className="h-10 w-full" disabled={loading}>
              {loading && <Loader2 className="size-4 animate-spin" />}
              Sign in
            </Button>
          </form>

          <div className="mt-6">
            <div className="relative mb-4 text-center">
              <span className="relative z-10 bg-background px-3 text-xs text-muted-foreground">
                or explore a demo role
              </span>
              <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ROLES.map((r) => (
                <button
                  key={r.role}
                  onClick={() => enter(r.role, `Demo ${r.label}`, `${r.role.toLowerCase()}@demo.shop`)}
                  className="rounded-lg border border-input px-3 py-2 text-sm font-medium transition-colors hover:border-brand hover:bg-brand/5 hover:text-brand"
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
