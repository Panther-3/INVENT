"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { suppliers as seed, type Supplier } from "@/lib/mock-data";
import { useProductsStore } from "@/store/products-store";
import { toInputValue } from "@/lib/date-range";

// Delivery state only. Whether an order is paid comes from `paid` vs `total`.
export type OrderStatus = "Ordered" | "Received";

export interface OrderLine {
  productId?: string;
  name: string;
  quantity: number;
  unitCost: number;
}

export interface SupplierOrder {
  id: string;
  date: string; // YYYY-MM-DD the order was placed
  status: OrderStatus;
  lines: OrderLine[];
  total: number;
  paid: number; // amount settled against this specific order
  expectedDate?: string; // YYYY-MM-DD, while waiting for delivery
  receivedDate?: string; // YYYY-MM-DD the goods came into stock
  reference?: string; // supplier's invoice or waybill number
  notes?: string;
}

export interface NewOrder {
  lines: OrderLine[];
  date: string;
  expectedDate?: string;
  reference?: string;
  notes?: string;
  received: boolean; // goods arrived with the order: put them in stock now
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

const today = () => toInputValue(new Date());
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Next PO number after the highest one in use, e.g. PO-1044. */
function nextOrderId(orders: Record<string, SupplierOrder[]>) {
  let max = 1000;
  for (const o of Object.values(orders).flat()) {
    const n = Number(/^PO-(\d+)$/.exec(o.id)?.[1]);
    if (n > max) max = n;
  }
  return `PO-${max + 1}`;
}

/** Bring an order's goods into stock and make what we paid each product's cost price. */
function stockIn(lines: OrderLine[]) {
  const ps = useProductsStore.getState();
  for (const l of lines) {
    if (!l.productId) continue;
    const p = ps.products.find((x) => x.id === l.productId);
    if (!p) continue;
    ps.updateProduct(l.productId, {
      quantity: p.quantity + l.quantity,
      stockKnown: true,
      ...(l.unitCost > 0 ? { costPrice: l.unitCost } : {}),
    });
  }
}

/** Older saved orders mixed payment into the status. */
function migrateStatus(o: SupplierOrder): SupplierOrder {
  const old = o.status as string;
  const status: OrderStatus = old === "Draft" || old === "Sent" || old === "Ordered" ? "Ordered" : "Received";
  return { ...o, status, paid: o.paid ?? 0 };
}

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
      id: "PO-1040", date: "2024-05-30", status: "Received", total: 1320, paid: 1320,
      lines: [{ name: "Engine Oil 4L", quantity: 24, unitCost: 55 }],
    },
  ],
  s4: [
    {
      id: "PO-1039", date: "2024-05-26", status: "Received", total: 780, paid: 780,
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
  createOrder: (id: string, order: NewOrder) => SupplierOrder | null;
  receiveOrder: (id: string, orderId: string) => void;
  cancelOrder: (id: string, orderId: string) => void;
}

export const useSuppliersStore = create<SuppliersState>()(
  persist(
    (set, get) => ({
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
          const remaining = order.total - (order.paid ?? 0);
          const applied = Math.min(amount, remaining);
          if (applied <= 0) return state;

          const updatedOrders = supplierOrders.map((o) => {
            if (o.id !== orderId) return o;
            return { ...o, paid: round2((o.paid ?? 0) + applied) };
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

      createOrder: (id, { lines: rawLines, date, expectedDate, reference, notes, received }) => {
        const lines = rawLines
          .filter((l) => l.quantity > 0)
          .map((l) => ({ ...l, unitCost: round2(Math.max(0, l.unitCost)) }));
        const total = round2(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
        if (lines.length === 0 || total <= 0) return null;

        const state = get();
        if (!state.suppliers.some((x) => x.id === id)) return null;
        if (received) stockIn(lines);

        const order: SupplierOrder = {
          id: nextOrderId(state.orders),
          date,
          status: received ? "Received" : "Ordered",
          lines,
          total,
          paid: 0,
          ...(received ? { receivedDate: today() } : expectedDate ? { expectedDate } : {}),
          ...(reference?.trim() ? { reference: reference.trim() } : {}),
          ...(notes?.trim() ? { notes: notes.trim() } : {}),
        };
        set((st) => ({
          suppliers: st.suppliers.map((x) =>
            x.id === id
              ? { ...x, outstanding: round2(x.outstanding + total), lastOrder: x.lastOrder > date && x.lastOrder !== "—" ? x.lastOrder : date }
              : x
          ),
          orders: { ...st.orders, [id]: [order, ...(st.orders[id] ?? [])] },
        }));
        return order;
      },

      receiveOrder: (id, orderId) => {
        const order = get().orders[id]?.find((o) => o.id === orderId);
        if (!order || order.status !== "Ordered") return;
        stockIn(order.lines);
        set((st) => ({
          orders: {
            ...st.orders,
            [id]: (st.orders[id] ?? []).map((o) =>
              o.id === orderId ? { ...o, status: "Received" as const, receivedDate: today(), expectedDate: undefined } : o
            ),
          },
        }));
      },

      // Only an order that hasn't arrived and hasn't been paid towards can be cancelled.
      cancelOrder: (id, orderId) =>
        set((st) => {
          const order = st.orders[id]?.find((o) => o.id === orderId);
          if (!order || order.status !== "Ordered" || (order.paid ?? 0) > 0) return st;
          return {
            suppliers: st.suppliers.map((x) =>
              x.id === id ? { ...x, outstanding: round2(Math.max(0, x.outstanding - order.total)) } : x
            ),
            orders: { ...st.orders, [id]: (st.orders[id] ?? []).filter((o) => o.id !== orderId) },
          };
        }),
    }),
    {
      name: "businessflow-suppliers",
      version: 3,
      // v1 orders had no `paid` field (which produced NaN balances). Reset to the
      // freshly seeded, reconciled state when migrating from an older shape.
      migrate: (persisted, version) => {
        if (version < 2) {
          return { suppliers: seededSuppliers, orders: SEED_ORDERS, payments: {} } as unknown as SuppliersState;
        }
        const state = persisted as SuppliersState;
        if (version < 3) {
          // v3 keeps delivery and payment apart. Existing orders are kept as they are.
          const orders: Record<string, SupplierOrder[]> = {};
          for (const [k, list] of Object.entries(state.orders ?? {})) orders[k] = list.map(migrateStatus);
          return { ...state, orders };
        }
        return state;
      },
    }
  )
);