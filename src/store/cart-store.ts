"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface CartLine {
  productId: string;
  name: string;
  brand?: string | null;
  unitPrice: number;
  quantity: number;
}

interface CartState {
  lines: CartLine[];
  addItem: (line: Omit<CartLine, "quantity"> & { quantity?: number }) => void;
  setQuantity: (productId: string, quantity: number) => void;
  setUnitPrice: (productId: string, unitPrice: number) => void;
  removeLine: (productId: string) => void;
  clear: () => void;
}

// Persisted to localStorage so the cart survives navigation and sessions until
// checkout or an explicit clear (per the spec).
export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      addItem: (line) =>
        set((state) => {
          const existing = state.lines.find((l) => l.productId === line.productId);
          if (existing) {
            return {
              lines: state.lines.map((l) =>
                l.productId === line.productId
                  ? { ...l, quantity: l.quantity + (line.quantity ?? 1) }
                  : l
              ),
            };
          }
          return { lines: [...state.lines, { ...line, quantity: line.quantity ?? 1 }] };
        }),
      setQuantity: (productId, quantity) =>
        set((state) => ({
          lines: state.lines
            .map((l) => (l.productId === productId ? { ...l, quantity } : l))
            .filter((l) => l.quantity > 0),
        })),
      setUnitPrice: (productId, unitPrice) =>
        set((state) => ({
          lines: state.lines.map((l) =>
            l.productId === productId ? { ...l, unitPrice: Math.max(0, unitPrice) } : l
          ),
        })),
      removeLine: (productId) =>
        set((state) => ({ lines: state.lines.filter((l) => l.productId !== productId) })),
      clear: () => set({ lines: [] }),
    }),
    { name: "businessflow-cart" }
  )
);
