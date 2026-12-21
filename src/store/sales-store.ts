"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
export type PaymentMethod = "Cash" | "Mobile Money" | "Card";
export interface SaleLine { name: string; quantity: number; unitPrice: number; unit?: string | null; }
export interface Sale {
  id: string; dateTime: string; method: PaymentMethod;
  total: number; received: number; change: number; itemCount: number; lines: SaleLine[];
}
const at = (d: number, h: number, m = 0) => { const x = new Date(); x.setDate(x.getDate() - d); x.setHours(h, m, 0, 0); return x.toISOString(); };
const mk = (id: string, d: number, h: number, method: PaymentMethod, lines: SaleLine[], received?: number): Sale => {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const total = Math.round(subtotal * 1.03 * 100) / 100; const rec = received ?? total;
  return { id, dateTime: at(d, h, ((h * 7) % 6) * 10), method, total, received: rec,
    change: method === "Cash" ? Math.max(0, rec - total) : 0, itemCount: lines.reduce((s, l) => s + l.quantity, 0), lines };
};
const SEED: Sale[] = [
  mk("s-1", 0, 9, "Cash", [{ name: "Brake Pad", quantity: 2, unitPrice: 85 }, { name: "Oil Filter", quantity: 1, unitPrice: 42 }], 250),
  mk("s-2", 0, 11, "Mobile Money", [{ name: "Engine Oil 4L", quantity: 1, unitPrice: 120 }]),
  mk("s-3", 0, 14, "Card", [{ name: "Carpet", quantity: 12, unitPrice: 30, unit: "yard" }]),
  mk("s-4", 1, 10, "Cash", [{ name: "Shock Absorber", quantity: 2, unitPrice: 210 }], 500),
  mk("s-6", 2, 12, "Cash", [{ name: "Steel Sheet", quantity: 0.5, unitPrice: 260, unit: "sheet" }], 150),
];
interface SalesState { sales: Sale[]; recordSale: (s: Omit<Sale, "id" | "dateTime">) => void; clear: () => void; }
export const useSalesStore = create<SalesState>()(persist((set) => ({
  sales: SEED,
  recordSale: (s) => set((st) => ({ sales: [{ ...s, id: `sale${Date.now()}`, dateTime: new Date().toISOString() }, ...st.sales].slice(0, 500) })),
  clear: () => set({ sales: [] }),
}), { name: "businessflow-sales", version: 2,
  migrate: (p, v) => (v < 2 ? { sales: SEED } as unknown as SalesState : p as SalesState) }));
export function takingsByMethod(sales: Sale[]): Record<PaymentMethod, number> {
  const t: Record<PaymentMethod, number> = { Cash: 0, "Mobile Money": 0, Card: 0 };
  for (const s of sales) t[s.method] += s.total; return t;
}