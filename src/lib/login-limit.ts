/**
 * Slows down password guessing. After a run of wrong passwords for one email,
 * only one try a minute is allowed until the right one is given. People already
 * signed in are not affected. Kept in memory: restarting the app clears it.
 */
const FREE_TRIES = 8;
const WAIT = 60_000;
const FORGET = 15 * 60_000;

const store = globalThis as unknown as { loginTries?: Map<string, { count: number; at: number }> };
const tries = (store.loginTries ??= new Map());

const keyOf = (email: string) => email.trim().toLowerCase();

/** Count a try before the password is checked, so many at once can't slip through. False: wait first. */
export function allowTry(email: string): boolean {
  const now = Date.now();
  if (tries.size > 5000) for (const [k, t] of tries) if (now - t.at > FORGET) tries.delete(k);
  const key = keyOf(email);
  const t = tries.get(key);
  if (!t || now - t.at > FORGET) {
    tries.set(key, { count: 1, at: now });
    return true;
  }
  if (t.count >= FREE_TRIES && now - t.at < WAIT) return false;
  t.count++;
  t.at = now;
  return true;
}

export const signedInOk = (email: string) => tries.delete(keyOf(email));
