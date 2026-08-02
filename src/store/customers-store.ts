"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { customers as seed, type Customer } from "@/lib/mock-data";

export interface Payment {
  id: string;
  date: string; // ISO date
  amount: number;
}

interface CustomersState {
  customers: Customer[];
  payments: Record<string, Payment[]>; // customerId -> payments (newest first)
  addCustomer: (c: { name: string; phone: string; email: string; openingBalance?: number }) => void;
  recordPayment: (id: string, amount: number) => void;
}

export const useCustomersStore = create<CustomersState>()(
  persist(
    (set) => ({
      customers: seed,
      payments: {},
      addCustomer: ({ name, phone, email, openingBalance = 0 }) =>
        set((s) => ({
          customers: [
            {
              id: `c${Date.now()}`,
              name,
              phone,
              email,
              totalSpent: 0,
              orders: 0,
              creditBalance: Math.max(0, openingBalance),
              lastPurchase: "—",
            },
            ...s.customers,
          ],
        })),
      recordPayment: (id, amount) =>
        set((s) => {
          const customer = s.customers.find((c) => c.id === id);
          if (!customer || amount <= 0) return s;
          // A payment can't exceed what's owed; the balance floors at zero.
          const applied = Math.min(amount, customer.creditBalance);
          if (applied <= 0) return s;
          const payment: Payment = {
            id: `p${Date.now()}`,
            date: new Date().toISOString().slice(0, 10),
            amount: applied,
          };
          return {
            customers: s.customers.map((c) =>
              c.id === id ? { ...c, creditBalance: c.creditBalance - applied } : c
            ),
            payments: { ...s.payments, [id]: [payment, ...(s.payments[id] ?? [])] },
          };
        }),
    }),
    { name: "businessflow-customers", version: 1 }
  )
);
