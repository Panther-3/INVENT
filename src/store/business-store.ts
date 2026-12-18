"use client";

import { create } from "zustand";

interface BusinessState {
  name: string;
  currency: string;
  logo: string | null;
  set: (patch: Partial<Pick<BusinessState, "name" | "currency" | "logo">>) => void;
}

// Not persisted — rehydrated from /api/business on each app load so it always
// matches the database. formatCurrency() reads currency through getCurrency().
export const useBusinessStore = create<BusinessState>((set) => ({
  name: "",
  currency: "GHS",
  logo: null,
  set: (patch) => set(patch),
}));

/** Non-hook reader so plain utilities can use the active currency. */
export function getCurrency(): string {
  return useBusinessStore.getState().currency || "GHS";
}