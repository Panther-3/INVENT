"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Boxes, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { navItems } from "./nav-config";
import { can } from "@/lib/permissions";
import { useAuthStore } from "@/store/auth-store";
import { useUIStore } from "@/store/ui-store";
import { cn } from "@/lib/utils";

export function Sidebar() {
  const pathname = usePathname();
  const role = useAuthStore((s) => s.user?.role);
  const businessName = useAuthStore((s) => s.user?.businessName);
  const {
    sidebarOpen,
    setSidebar,
    sidebarCollapsed: collapsed,
    toggleSidebarCollapsed,
  } = useUIStore();

  const visible = navItems.filter((i) => can(role, i.permission));

  return (
    <>
      {/* Mobile scrim */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setSidebar(false)}
          aria-hidden
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-sidebar text-sidebar-foreground transition-all duration-200 lg:static lg:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
          // Collapse to an icon rail on desktop only.
          collapsed ? "lg:w-16" : "lg:w-64"
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center gap-2.5 border-b border-sidebar-border px-5",
            collapsed && "lg:justify-center lg:px-0"
          )}
        >
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand text-brand-foreground">
            <Boxes className="size-5" />
          </div>
          <div className={cn("min-w-0 flex-1", collapsed && "lg:hidden")}>
            <p className="truncate text-sm font-semibold leading-tight">BusinessFlow</p>
            <p className="truncate text-xs text-sidebar-muted" title={businessName ?? "ERP"}>
              {businessName ?? "ERP"}
            </p>
          </div>
          <button
            onClick={() => setSidebar(false)}
            className="shrink-0 rounded-md p-1 text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground lg:hidden"
            aria-label="Close menu"
          >
            <X className="size-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {visible.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebar(false)}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  collapsed && "lg:justify-center lg:gap-0 lg:px-0",
                  active
                    ? "bg-sidebar-accent text-sidebar-foreground"
                    : "text-sidebar-muted hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                )}
              >
                <Icon className={cn("size-[18px] shrink-0", active && "text-brand")} />
                <span className={cn(collapsed && "lg:hidden")}>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Collapse control — lives inside the sidebar, desktop only */}
        <div className="border-t border-sidebar-border p-3">
          <button
            onClick={toggleSidebarCollapsed}
            className={cn(
              "hidden w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-muted transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground lg:flex",
              collapsed && "lg:justify-center lg:gap-0 lg:px-0"
            )}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-[18px] shrink-0" />
            ) : (
              <PanelLeftClose className="size-[18px] shrink-0" />
            )}
            <span className={cn(collapsed && "lg:hidden")}>Collapse</span>
          </button>
          <p className={cn("px-1 pt-2 text-xs text-sidebar-muted", collapsed && "lg:hidden")}>
            v0.1.0 · Starter
          </p>
        </div>
      </aside>
    </>
  );
}