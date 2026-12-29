"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Boxes, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { navItems } from "./nav-config";
import { useOfflineState, type OfflineState } from "@/lib/offline/app-cache";
import { can } from "@/lib/permissions";
import { useAuthStore } from "@/store/auth-store";
import { useUIStore } from "@/store/ui-store";
import { useBusinessStore } from "@/store/business-store";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

// Whether this device can open the app without a connection.
const OFFLINE_NOTE: Record<OfflineState, string> = {
  checking: "",
  ready: "Ready to work offline",
  saving: "Saving for offline use…",
  unavailable: "Offline: keep this tab open",
  off: "",
};

export function Sidebar() {
  const offline = useOfflineState((s) => s.state);
  const pathname = usePathname();
  const role = useAuthStore((s) => s.user?.role);
  const sessionBusinessName = useAuthStore((s) => s.user?.businessName);
  const savedName = useBusinessStore((s) => s.name);
  const logo = useBusinessStore((s) => s.logo);
  const profileLoaded = useBusinessStore((s) => s.loaded);
  const businessName = savedName || sessionBusinessName;
  // Only show the business name under the app name when it adds something (e.g. a branch name).
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const showBusiness = !!businessName && !plain(APP_NAME).startsWith(plain(businessName));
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
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-sidebar text-sidebar-foreground transition-all duration-200 print:hidden lg:static lg:translate-x-0",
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
          {/* The logo saved in Settings; the default mark when there isn't one. */}
          <div
            className={cn(
              "flex shrink-0 items-center justify-center overflow-hidden rounded-lg",
              // The picture fills the tile edge to edge and is never cut off. A wide logo
              // gets a little more room, as long as the app name still fits.
              logo ? "h-10 min-w-10 bg-white" : "size-9",
              logo ? "" : profileLoaded ? "bg-brand text-brand-foreground" : "bg-sidebar-accent"
            )}
            title={businessName ?? undefined}
          >
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt={businessName ? `${businessName} logo` : "Logo"} className={cn("h-10 w-auto max-w-14 object-contain", collapsed && "lg:max-w-10")} />
            ) : profileLoaded ? (
              <Boxes className="size-5" />
            ) : null}
          </div>
          <div className={cn("min-w-0 flex-1", collapsed && "lg:hidden")}>
            <p className="truncate text-sm font-semibold leading-tight" title={APP_NAME}>{APP_NAME}</p>
            {showBusiness && (
              <p className="truncate text-xs text-sidebar-muted" title={businessName}>
                {businessName}
              </p>
            )}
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
            v0.1.0{OFFLINE_NOTE[offline] && ` · ${OFFLINE_NOTE[offline]}`}
          </p>
        </div>
      </aside>
    </>
  );
}