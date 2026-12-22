"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell, ShoppingCart, Wallet, ClipboardList, AlertTriangle,
  UserPlus, FileText, Info, Check, X, CheckCheck, Receipt, Undo2, Package, Truck
} from "lucide-react";
import { useNotificationsStore, type NotificationKind } from "@/store/notifications-store";
import { useProductsStore } from "@/store/products-store";
import { useCustomersStore } from "@/store/customers-store";
import { useSuppliersStore } from "@/store/suppliers-store";
import { formatCurrency, formatNumber, cn } from "@/lib/utils";

const KIND_STYLE: Record<NotificationKind, { icon: typeof Bell; tone: string }> = {
  sale: { icon: ShoppingCart, tone: "bg-success/10 text-success" },
  return: { icon: Undo2, tone: "bg-brand/10 text-brand" },
  payment: { icon: Wallet, tone: "bg-success/10 text-success" },
  order: { icon: ClipboardList, tone: "bg-brand/10 text-brand" },
  expense: { icon: Receipt, tone: "bg-destructive/10 text-destructive" },
  stock: { icon: AlertTriangle, tone: "bg-warning/10 text-warning" },
  customer: { icon: UserPlus, tone: "bg-brand/10 text-brand" },
  supplier: { icon: Truck, tone: "bg-brand/10 text-brand" },
  product: { icon: Package, tone: "bg-brand/10 text-brand" },
  document: { icon: FileText, tone: "bg-muted text-muted-foreground" },
  system: { icon: Info, tone: "bg-muted text-muted-foreground" },
};

// Fallback destination per kind when a notification carries no explicit href.
const KIND_HREF: Partial<Record<NotificationKind, string>> = {
  sale: "/pos",
  return: "/returns",
  payment: "/customers",
  order: "/suppliers",
  expense: "/finance",
  stock: "/inventory",
  customer: "/customers",
  supplier: "/suppliers",
  product: "/inventory",
  document: "/documents",
};

// Per-user view state for the shared (server) feed, kept on this device only.
const READ_KEY = "bf-notif-read";
const DISMISS_KEY = "bf-notif-dismissed";

function loadIdSet(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(key) || "[]"));
  } catch {
    return new Set();
  }
}
function saveIdSet(key: string, set: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    /* ignore quota/availability errors */
  }
}

function timeAgo(iso: string) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "yesterday" : `${d}d ago`;
}

type ServerNotification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  createdAt: string;
};

type UiNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body?: string;
  href?: string;
  createdAt: string;
  read: boolean;
};

const kindOf = (type: string): NotificationKind =>
  type in KIND_STYLE ? (type as NotificationKind) : "system";

export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Local (per-device) store — used only as a fallback when the shared feed
  // can't be reached (e.g. no database or no signed-in session yet).
  const localItems = useNotificationsStore((s) => s.items);
  const localMarkRead = useNotificationsStore((s) => s.markRead);
  const localMarkAllRead = useNotificationsStore((s) => s.markAllRead);
  const localRemove = useNotificationsStore((s) => s.remove);
  const localClearAll = useNotificationsStore((s) => s.clearAll);

  // Shared feed pulled from the server. null => fall back to the local store.
  const [serverItems, setServerItems] = useState<ServerNotification[] | null>(null);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setReadIds(loadIdSet(READ_KEY));
    setDismissedIds(loadIdSet(DISMISS_KEY));
  }, []);

  const fetchServer = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) {
        setServerItems(null);
        return;
      }
      const data = await res.json();
      setServerItems(Array.isArray(data.notifications) ? data.notifications : []);
    } catch {
      setServerItems(null);
    }
  }, []);

  useEffect(() => {
    fetchServer();
    const interval = setInterval(fetchServer, 25_000);
    const onFocus = () => fetchServer();
    window.addEventListener("focus", onFocus);
    window.addEventListener("notifications:refresh", fetchServer);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("notifications:refresh", fetchServer);
    };
  }, [fetchServer]);

  const usingServer = serverItems !== null;

  const items: UiNotification[] = usingServer
    ? serverItems!
        .filter((n) => !dismissedIds.has(n.id))
        .map((n) => {
          const kind = kindOf(n.type);
          return {
            id: n.id,
            kind,
            title: n.title,
            body: n.body ?? undefined,
            href: n.href ?? KIND_HREF[kind],
            createdAt: n.createdAt,
            read: readIds.has(n.id),
          };
        })
    : localItems.map((n) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        href: n.href,
        createdAt: n.createdAt,
        read: n.read,
      }));

  const unread = items.filter((n) => !n.read).length;

  const markRead = (id: string) => {
    if (usingServer) {
      setReadIds((prev) => {
        const next = new Set(prev).add(id);
        saveIdSet(READ_KEY, next);
        return next;
      });
    } else {
      localMarkRead(id);
    }
  };

  const markAllRead = () => {
    if (usingServer) {
      setReadIds((prev) => {
        const next = new Set(prev);
        items.forEach((n) => next.add(n.id));
        saveIdSet(READ_KEY, next);
        return next;
      });
    } else {
      localMarkAllRead();
    }
  };

  const dismiss = (id: string) => {
    if (usingServer) {
      setDismissedIds((prev) => {
        const next = new Set(prev).add(id);
        saveIdSet(DISMISS_KEY, next);
        return next;
      });
    } else {
      localRemove(id);
    }
  };

  const clearAll = () => {
    if (usingServer) {
      setDismissedIds((prev) => {
        const next = new Set(prev);
        items.forEach((n) => next.add(n.id));
        saveIdSet(DISMISS_KEY, next);
        return next;
      });
    } else {
      localClearAll();
    }
  };

  // Live "needs attention" figures, always current from the data stores.
  const products = useProductsStore((s) => s.products);
  const customers = useCustomersStore((s) => s.customers);
  const suppliers = useSuppliersStore((s) => s.suppliers);

  const lowStock = products.filter((p) => p.stockKnown && p.quantity <= p.reorderLevel).length;
  const owed = customers.reduce((sum, c) => sum + c.creditBalance, 0);
  const payables = suppliers.reduce((sum, s) => sum + s.outstanding, 0);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const attention = [
    lowStock > 0 && { key: "stock", label: `${formatNumber(lowStock)} products low on stock`, href: "/inventory", tone: "text-warning" },
    owed > 0 && { key: "owed", label: `${formatCurrency(owed)} owed by customers`, href: "/customers", tone: "text-foreground" },
    payables > 0 && { key: "pay", label: `${formatCurrency(payables)} payable to suppliers`, href: "/suppliers", tone: "text-destructive" },
  ].filter(Boolean) as { key: string; label: string; href: string; tone: string }[];

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label="Notifications"
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-destructive-foreground">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-card shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="text-sm font-semibold">
              Notifications {unread > 0 && <span className="text-muted-foreground">· {unread} new</span>}
            </p>
            {unread > 0 && (
              <button onClick={markAllRead} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                <CheckCheck className="size-3.5" /> Mark all read
              </button>
            )}
          </div>

          {attention.length > 0 && (
            <div className="space-y-1 border-b border-border bg-muted/30 p-2">
              {attention.map((a) => (
                <Link
                  key={a.key}
                  href={a.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-muted"
                >
                  <span className={cn("font-medium", a.tone)}>{a.label}</span>
                  <span className="text-muted-foreground">View →</span>
                </Link>
              ))}
            </div>
          )}

          <div className="max-h-[22rem] overflow-y-auto">
            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Bell className="size-5" />
                </div>
                <p className="text-sm text-muted-foreground">You&apos;re all caught up.</p>
              </div>
            ) : (
              <ul>
                {items.map((n) => {
                  const { icon: Icon, tone } = KIND_STYLE[n.kind];
                  const body = (
                    <div className="flex gap-3">
                      <div className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg", tone)}>
                        <Icon className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium leading-snug">{n.title}</p>
                        {n.body && <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p>}
                        <p className="mt-1 text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</p>
                      </div>
                      {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
                    </div>
                  );
                  return (
                    <li key={n.id} className={cn("group relative border-b border-border/60 last:border-0", !n.read && "bg-brand/[0.03]")}>
                      {n.href ? (
                        <Link href={n.href} onClick={() => { markRead(n.id); setOpen(false); }} className="block px-4 py-3 hover:bg-muted/50">
                          {body}
                        </Link>
                      ) : (
                        <button onClick={() => markRead(n.id)} className="block w-full px-4 py-3 text-left hover:bg-muted/50">
                          {body}
                        </button>
                      )}
                      <div className="absolute right-2 top-2 hidden gap-0.5 group-hover:flex">
                        {!n.read && (
                          <button onClick={() => markRead(n.id)} className="rounded-md bg-background/80 p-1 text-muted-foreground hover:text-foreground" aria-label="Mark read">
                            <Check className="size-3.5" />
                          </button>
                        )}
                        <button onClick={() => dismiss(n.id)} className="rounded-md bg-background/80 p-1 text-muted-foreground hover:text-destructive" aria-label="Dismiss">
                          <X className="size-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {items.length > 0 && (
            <div className="border-t border-border px-4 py-2 text-right">
              <button onClick={clearAll} className="text-xs text-muted-foreground hover:text-destructive">Clear all</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}