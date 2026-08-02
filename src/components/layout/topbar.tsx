"use client";

import { useRouter } from "next/navigation";
import { Menu, PanelLeft, Search, LogOut, ShoppingCart } from "lucide-react";
import { SyncIndicator } from "./sync-indicator";
import { NotificationCenter } from "./notification-center";
import { useAuthStore } from "@/store/auth-store";
import { useUIStore } from "@/store/ui-store";
import { useCartStore } from "@/store/cart-store";
import { isSalesperson } from "@/lib/roles";
import { Button } from "@/components/ui/button";

export function Topbar() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const toggleSidebarCollapsed = useUIStore((s) => s.toggleSidebarCollapsed);
  const toggleCart = useUIStore((s) => s.toggleCart);
  const cartCount = useCartStore((s) => s.lines.reduce((n, l) => n + l.quantity, 0));
  const showCart = isSalesperson(user?.role);

  const initials = user?.name
    ? user.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()
    : "?";

  function handleSignOut() {
    signOut();
    router.replace("/login");
  }

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur lg:px-6">
      <button
        onClick={toggleSidebar}
        className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="size-5" />
      </button>
      <button
        onClick={toggleSidebarCollapsed}
        className="hidden rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground lg:inline-flex"
        aria-label="Collapse sidebar"
      >
        <PanelLeft className="size-5" />
      </button>

      <div className="relative hidden max-w-md flex-1 sm:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          placeholder="Search products, sales, customers…"
          className="h-9 w-full rounded-lg border border-input bg-muted/40 pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus:border-brand focus:bg-background"
        />
      </div>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <SyncIndicator />
        {showCart && (
          <button
            onClick={toggleCart}
            className="relative rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Open cart"
          >
            <ShoppingCart className="size-5" />
            {cartCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold leading-4 text-brand-foreground">
                {cartCount}
              </span>
            )}
          </button>
        )}
        <NotificationCenter />

        <div className="flex items-center gap-2 pl-1">
          <div className="flex size-8 items-center justify-center rounded-full bg-brand/10 text-xs font-semibold text-brand">
            {initials}
          </div>
          <div className="hidden text-right leading-tight md:block">
            <p className="text-sm font-medium">{user?.name ?? "Guest"}</p>
            <p className="text-xs capitalize text-muted-foreground">
              {user?.role?.toLowerCase().replace("_", " ") ?? ""}
            </p>
          </div>
        </div>

        <Button variant="ghost" size="icon" onClick={handleSignOut} aria-label="Sign out">
          <LogOut className="size-[18px]" />
        </Button>
      </div>
    </header>
  );
}