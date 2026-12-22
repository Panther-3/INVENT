"use client";

import { useAuthStore } from "@/store/auth-store";
import { clearSaved } from "@/lib/offline/saved";
import type { SessionUser } from "@/types";

const ENDED = "session:ended";
// Signed out while the server couldn't be reached: its cookie still has to be cleared.
const SIGN_OUT_PENDING = "bf-sign-out-pending";

/** Call when any request answers 401. The guard then asks the server who is signed in. */
export const sessionEnded = () => window.dispatchEvent(new Event(ENDED));
export function onSessionEnded(fn: () => void) {
  window.addEventListener(ENDED, fn);
  return () => window.removeEventListener(ENDED, fn);
}

async function clearCookie(): Promise<boolean> {
  try {
    const res = await fetch("/api/auth/logout", { method: "POST", signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return false;
    localStorage.removeItem(SIGN_OUT_PENDING);
    return true;
  } catch {
    return false;
  }
}

export async function signOut() {
  localStorage.setItem(SIGN_OUT_PENDING, "1");
  useAuthStore.getState().setUser(null);
  await clearSaved();
  await clearCookie();
}

/** A successful sign-in replaces the old cookie, so nothing is left to clear. */
export function signedIn(user: SessionUser) {
  localStorage.removeItem(SIGN_OUT_PENDING);
  useAuthStore.getState().setUser(user);
}

export type SessionCheck = "ok" | "signed-out" | "unreachable";

/** Ask the server who is signed in, and make the app agree with it. */
export async function checkSession(): Promise<SessionCheck> {
  const { setUser } = useAuthStore.getState();
  if (localStorage.getItem(SIGN_OUT_PENDING)) {
    setUser(null);
    await clearCookie();
    return "signed-out";
  }
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    if (res.ok) {
      setUser((await res.json()).user);
      return "ok";
    }
    if (res.status === 401) {
      setUser(null);
      await clearSaved();
      return "signed-out";
    }
  } catch {
    /* no answer */
  }
  return "unreachable";
}
