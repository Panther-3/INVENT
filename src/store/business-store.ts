"use client";

import { create } from "zustand";

interface BusinessState {
  name: string;
  currency: string;
  logo: string | null;
  loaded: boolean; // true once the profile has been read (or couldn't be)
  set: (patch: Partial<Pick<BusinessState, "name" | "currency" | "logo" | "loaded">>) => void;
}

// Not persisted — rehydrated from /api/business on each app load so it always
// matches the database. formatCurrency() reads currency through getCurrency().
export const useBusinessStore = create<BusinessState>((set) => ({
  name: "",
  currency: "GHS",
  logo: null,
  loaded: false,
  set: (patch) => set(patch),
}));

/** Non-hook reader so plain utilities can use the active currency. */
export function getCurrency(): string {
  return useBusinessStore.getState().currency || "GHS";
}