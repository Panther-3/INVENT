"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { suppliers as seed, type Supplier } from "@/lib/mock-data";
import { useProductsStore } from "@/store/products-store";

export type OrderStatus = "Draft" | "Sent" | "Received" | "Paid";

export interface OrderLine {
  productId?: string;
  name: string;
  quantity: number;
  unitCost: number;
}

export interface SupplierOrder {
  id: string;
  date: string; // ISO date
  status: OrderStatus;
  lines: OrderLine[];
  total: number;
  paid: number; // amount settled against this specific order
}

export interface SupplierPayment {
  id: string;
  date: string;
  amount: number;
  orderId: string; // payments are tied to a particular order
}

export type NewSupplier = Omit<Supplier, "id" | "outstanding" | "lastOrder"> & {
  outstanding?: number;
  lastOrder?: string;
};

const today = () => new Date().toISOString().slice(0, 10);

// Seeded order history, reconciled with each supplier's opening balance so the
// numbers line up (Received orders sum to what we owe; Paid orders are history).
const SEED_ORDERS: Record<string, SupplierOrder[]> = {
  s1: [
    {
      id: "PO-1043", date: "2024-06-09", status: "Received", total: 1850, paid: 0,
      lines: [
        { name: "Brake Pad", quantity: 20, unitCost: 45 },
        { name: "Oil Filter", quantity: 30, unitCost: 18 },
        { name: "Wiper Blade", quantity: 20, unitCost: 20.5 },
      ],
    },
  ],
  s2: [
    {
      id: "PO-1042", date: "2024-06-04", status: "Received", total: 3200, paid: 1000,
      lines: [
        { name: "Shock Absorber", quantity: 12, unitCost: 150 },
        { name: "Ball Joint", quantity: 20, unitCost: 70 },
      ],
    },
    {
      id: "PO-1036", date: "2024-05-18", status: "Received", total: 1000, paid: 1000,
      lines: [{ name: "Control Arm", quantity: 10, unitCost: 100 }],
    },
  ],
  s3: [
    {
      id: "PO-1040", date: "2024-05-30", status: "Paid", total: 1320, paid: 1320,
      lines: [{ name: "Engine Oil 4L", quantity: 24, unitCost: 55 }],
    },
  ],
  s4: [
    {
      id: "PO-1039", date: "2024-05-26", status: "Paid", total: 780, paid: 780,
      lines: [
        { name: "Claw Hammer", quantity: 10, unitCost: 40 },
        { name: "Spanner Set", quantity: 10, unitCost: 38 },
      ],
    },
  ],
  s5: [
    {
      id: "PO-1041", date: "2024-06-07", status: "Received", total: 640, paid: 0,
      lines: [{ name: "Car Battery", quantity: 2, unitCost: 320 }],
    },
  ],
};

// Opening balances are derived from the seeded orders so the supplier total and
// the sum of per-order remainders always agree.
const orderBalance = (o: SupplierOrder) => o.total - o.paid;
const seededSuppliers: Supplier[] = seed.map((s) => ({
  ...s,
  outstanding: (SEED_ORDERS[s.id] ?? []).reduce((sum, o) => sum + orderBalance(o), 0),
}));

interface SuppliersState {
  suppliers: Supplier[];
  orders: Record<string, SupplierOrder[]>;
  payments: Record<string, SupplierPayment[]>;
  addSupplier: (s: NewSupplier) => void;
  updateSupplier: (id: string, patch: Partial<Supplier>) => void;
  removeSupplier: (id: string) => void;
  recordPayment: (id: string, orderId: string, amount: number) => void;
  createOrder: (id: string, lines: OrderLine[]) => void;
}

export const useSuppliersStore = create<SuppliersState>()(
  persist(
    (set) => ({
      suppliers: seededSuppliers,
      orders: SEED_ORDERS,
      payments: {},

      addSupplier: (s) =>
        set((state) => ({
          suppliers: [
            {
              id: `s${Date.now()}`,
              outstanding: s.outstanding ?? 0,
              lastOrder: s.lastOrder ?? "—",
              ...s,
            },
            ...state.suppliers,
          ],
        })),

      updateSupplier: (id, patch) =>
        set((state) => ({
          suppliers: state.suppliers.map((x) => (x.id === id ? { ...x, ...patch } : x)),
        })),

      removeSupplier: (id) =>
        set((state) => {
          const orders = { ...state.orders };
          const payments = { ...state.payments };
          delete orders[id];
          delete payments[id];
          return { suppliers: state.suppliers.filter((x) => x.id !== id), orders, payments };
        }),

      recordPayment: (id, orderId, amount) =>
        set((state) => {
          const supplierOrders = state.orders[id] ?? [];
          const order = supplierOrders.find((o) => o.id === orderId);
          if (!order || amount <= 0) return state;
          const remaining = order.total - order.paid;
          const applied = Math.min(amount, remaining);
          if (applied <= 0) return state;

          const updatedOrders = supplierOrders.map((o) => {
            if (o.id !== orderId) return o;
            const paid = o.paid + applied;
            return { ...o, paid, status: (paid >= o.total ? "Paid" : o.status) as OrderStatus };
          });
          const payment: SupplierPayment = { id: `sp${Date.now()}`, date: today(), amount: applied, orderId };
          return {
            suppliers: state.suppliers.map((x) =>
              x.id === id ? { ...x, outstanding: Math.max(0, x.outstanding - applied) } : x
            ),
            orders: { ...state.orders, [id]: updatedOrders },
            payments: { ...state.payments, [id]: [payment, ...(state.payments[id] ?? [])] },
          };
        }),

      createOrder: (id, rawLines) => {
        const lines = rawLines
          .filter((l) => l.quantity > 0)
          .map((l) => ({ ...l, unitCost: Math.max(0, l.unitCost) }));
        if (lines.length === 0) return;
        const total = lines.reduce((s, l) => s + l.quantity * l.unitCost, 0);
        const date = today();

        // Receiving an order brings stock in — bump linked products.
        const ps = useProductsStore.getState();
        lines.forEach((l) => {
          if (!l.productId) return;
          const p = ps.products.find((x) => x.id === l.productId);
          if (p) ps.updateProduct(l.productId, { quantity: p.quantity + l.quantity, stockKnown: true });
        });

        const order: SupplierOrder = {
          id: `PO-${Date.now().toString().slice(-5)}`,
          date,
          status: "Received",
          lines,
          total,
          paid: 0,
        };
        set((state) => ({
          suppliers: state.suppliers.map((x) =>
            x.id === id ? { ...x, outstanding: x.outstanding + total, lastOrder: date } : x
          ),
          orders: { ...state.orders, [id]: [order, ...(state.orders[id] ?? [])] },
        }));
      },
    }),
    {
      name: "businessflow-suppliers",
      version: 2,
      // v1 orders had no `paid` field (which produced NaN balances). Reset to the
      // freshly seeded, reconciled state when migrating from an older shape.
      migrate: (persisted, version) => {
        if (version < 2) {
          return { suppliers: seededSuppliers, orders: SEED_ORDERS, payments: {} } as unknown as SuppliersState;
        }
        return persisted as SuppliersState;
      },
    }
  )
);