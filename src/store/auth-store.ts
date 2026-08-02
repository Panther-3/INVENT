"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SessionUser } from "@/types";

interface AuthState {
  user: SessionUser | null;
  token: string | null;
  setSession: (user: SessionUser, token: string) => void;
  signOut: () => void;
}

// NOTE: this persists the demo session in localStorage so the starter is usable
// without a backend. For production, store the JWT in an httpOnly cookie set by
// the server and treat the client store as a non-authoritative cache.
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      setSession: (user, token) => set({ user, token }),
      signOut: () => set({ user: null, token: null }),
    }),
    { name: "businessflow-auth" }
  )
);
