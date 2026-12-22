"use client";

/**
 * Figures kept on this device so pages can show them without a connection.
 *
 * Separate from the queue of waiting sales on purpose: this can be thrown away
 * and downloaded again, and filling it up can never cost a sale its space.
 * Everything here belongs to the signed-in user and is erased on sign-out.
 */
const DB = "canadas-ventures-saved";
const STORE = "saved";

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T>((resolve, reject) => {
      const req = work(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined; // private window or full disk: the app still works, only without saved figures
  }
}

export const getSaved = <T>(key: string) => run<T>("readonly", (s) => s.get(key));
export const setSaved = (key: string, value: unknown) => run("readwrite", (s) => s.put(value, key));
export const deleteSaved = (key: string) => run("readwrite", (s) => s.delete(key));
export const allSaved = <T>(range: IDBKeyRange) => run<T[]>("readonly", (s) => s.getAll(range));
export const clearSaved = () => run("readwrite", (s) => s.clear());
