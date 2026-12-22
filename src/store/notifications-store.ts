"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { pushNotification } from "@/lib/notify";

export type NotificationKind =
  | "sale"
  | "return"
  | "payment"
  | "order"
  | "expense"
  | "stock"
  | "customer"
  | "supplier"
  | "product"
  | "document"
  | "system";

export interface Notification {
  id: string;
  kind: NotificationKind;
  title: string;
  body?: string;
  href?: string;
  createdAt: string; // ISO datetime
  read: boolean;
}

// minutes-ago -> ISO, for believable seeded timestamps
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

const SEED: Notification[] = [
  { id: "seed-stock", kind: "stock", title: "Low stock alert", body: "Several products are at or below their reorder level.", href: "/inventory", createdAt: ago(35), read: false },
  { id: "seed-pay", kind: "payment", title: "Payment received", body: "Kwabena Osei paid ₵500 toward their balance.", href: "/customers", createdAt: ago(140), read: false },
  { id: "seed-order", kind: "order", title: "Purchase order received", body: "PO-1043 from AutoParts Ghana Ltd — ₵1,850.", href: "/suppliers", createdAt: ago(520), read: true },
  { id: "seed-doc", kind: "document", title: "New document uploaded", body: "Q2 Stock Count.xlsx was added to Documents.", href: "/documents", createdAt: ago(1500), read: true },
  { id: "seed-welcome", kind: "system", title: "Welcome to Canada's Ventures ERP", body: "Your workspace is ready — explore the modules from the sidebar.", createdAt: ago(2880), read: true },
];

interface NotificationsState {
  items: Notification[];
  add: (n: Omit<Notification, "id" | "createdAt" | "read"> & { id?: string; read?: boolean }) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  remove: (id: string) => void;
  clearAll: () => void;
}

export const useNotificationsStore = create<NotificationsState>()(
  persist(
    (set) => ({
      items: SEED,
      add: (n) => {
        // Broadcast to every user of the business via the shared (DB) feed.
        // Fire-and-forget; the local item below is the offline/no-DB fallback.
        if (typeof window !== "undefined") {
          void pushNotification(n.kind, n.title, n.body, n.href);
        }
        set((s) => ({
          items: [
            { ...n, id: n.id ?? `n${Date.now()}`, createdAt: new Date().toISOString(), read: n.read ?? false },
            ...s.items,
          ].slice(0, 50), // keep the log bounded
        }));
      },
      markRead: (id) => set((s) => ({ items: s.items.map((x) => (x.id === id ? { ...x, read: true } : x)) })),
      markAllRead: () => set((s) => ({ items: s.items.map((x) => ({ ...x, read: true })) })),
      remove: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
      clearAll: () => set({ items: [] }),
    }),
    {
      name: "businessflow-notifications", // storage key kept so saved notifications aren't lost
      version: 2,
      // v2: the app was renamed; update the old welcome message on devices that saved it.
      migrate: (persisted, version) => {
        const state = persisted as NotificationsState;
        if (version < 2 && Array.isArray(state?.items)) {
          return {
            ...state,
            items: state.items.map((n) =>
              n.title === "Welcome to BusinessFlow" ? { ...n, title: "Welcome to Canada's Ventures ERP" } : n
            ),
          };
        }
        return state;
      },
    }
  )
);