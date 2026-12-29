"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface CartLine {
  productId: string;
  name: string;
  brand?: string | null;
  unitPrice: number;
  quantity: number;
}

/** Who the cart is for. Null for a walk-in. */
export interface CartCustomer {
  id: string;
  name: string;
  phone: string;
  isNew?: boolean; // typed in at the till; added to the customers page with the sale
}

interface CartState {
  lines: CartLine[];
  customer: CartCustomer | null;
  setCustomer: (customer: CartCustomer | null) => void;
  addItem: (line: Omit<CartLine, "quantity"> & { quantity?: number }) => void;
  setQuantity: (productId: string, quantity: number) => void;
  setUnitPrice: (productId: string, unitPrice: number) => void;
  removeLine: (productId: string) => void;
  clear: () => void;
}

/** A full disk must not stop a sale: the cart then lasts only until the page is closed. */
const storage = {
  getItem: (key: string) => localStorage.getItem(key),
  removeItem: (key: string) => localStorage.removeItem(key),
  setItem: (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      localStorage.removeItem(key); // rather than bring back an older cart
    }
  },
};

// Persisted to localStorage so the cart survives navigation and sessions until
// checkout or an explicit clear (per the spec).
export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      customer: null,
      setCustomer: (customer) => set({ customer }),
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
      clear: () => set({ lines: [], customer: null }),
    }),
    { name: "businessflow-cart", storage: createJSONStorage(() => storage) }
  )
);
