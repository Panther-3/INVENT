"use client";

import { create } from "zustand";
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

interface NotificationsState {
  /** Tell every user of the business (see lib/notify.ts). */
  add: (n: { kind: NotificationKind; title: string; body?: string; href?: string }) => void;
}

export const useNotificationsStore = create<NotificationsState>()(() => ({
  add: (n) => pushNotification(n.kind, n.title, n.body, n.href),
}));
