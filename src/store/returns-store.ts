"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ReturnReason = "Faulty" | "Disliked" | "Wrong item" | "Expired" | "Other";
export type RefundMethod = "Cash" | "Mobile Money" | "Card" | "Store credit";

export const RETURN_REASONS: ReturnReason[] = ["Faulty", "Disliked", "Wrong item", "Expired", "Other"];
export const REFUND_METHODS: RefundMethod[] = ["Cash", "Mobile Money", "Card", "Store credit"];

export interface ReturnLine {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number; // refund price per unit
  reason: ReturnReason;
  restock: boolean; // put the units back into sellable stock
}

export interface ReturnRecord {
  id: string;
  dateTime: string; // ISO
  reference?: string; // optional original receipt / sale number
  customer?: string; // optional customer name
  method: RefundMethod;
  cashier: string;
  lines: ReturnLine[];
  refundTotal: number;
}

interface ReturnsState {
  returns: ReturnRecord[];
  recordReturn: (r: Omit<ReturnRecord, "id" | "dateTime" | "refundTotal">) => ReturnRecord;
  clear: () => void;
}

export const useReturnsStore = create<ReturnsState>()(
  persist(
    (set) => ({
      returns: [],
      recordReturn: (r) => {
        const refundTotal = r.lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
        const record: ReturnRecord = {
          ...r,
          id: `RET-${Date.now().toString().slice(-6)}`,
          dateTime: new Date().toISOString(),
          refundTotal,
        };
        set((s) => ({ returns: [record, ...s.returns].slice(0, 500) }));
        return record;
      },
      clear: () => set({ returns: [] }),
    }),
    { name: "businessflow-returns", version: 1 }
  )
);

export interface ReturnsDay {
  date: string;
  count: number;
  refund: number;
}

/** Group returns into per-day rows (newest first). */
export function returnsByDay(returns: ReturnRecord[]): ReturnsDay[] {
  const map = new Map<string, ReturnsDay>();
  for (const r of returns) {
    const date = r.dateTime.slice(0, 10);
    const d = map.get(date) ?? { date, count: 0, refund: 0 };
    d.count += 1;
    d.refund += r.refundTotal;
    map.set(date, d);
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
}