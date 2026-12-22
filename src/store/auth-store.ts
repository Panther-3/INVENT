"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SessionUser } from "@/types";

interface AuthState {
  user: SessionUser | null;
  setUser: (user: SessionUser | null) => void;
}

/**
 * Who the server last said is signed in. For display only.
 *
 * This is not the login: that is an httpOnly cookie page scripts can't read,
 * checked by the server on every request. Editing this copy changes nothing but
 * the labels on this screen until the next check. It is saved so the app can
 * keep working through a connection failure (see AuthGuard).
 */
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      setUser: (user) => set({ user }),
    }),
    {
      name: "businessflow-auth",
      version: 1,
      // Version 0 also kept a copy of the login token here. Drop it.
      migrate: (saved) => ({ user: (saved as { user?: SessionUser } | null)?.user ?? null }) as AuthState,
      partialize: (s) => ({ user: s.user }) as AuthState,
    }
  )
);
