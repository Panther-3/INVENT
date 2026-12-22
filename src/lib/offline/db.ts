"use client";

import Dexie, { type Table } from "dexie";

// Offline-first local mirror. Mutations made while offline are written here and
// pushed to the server by the sync engine when connectivity returns.

export type SyncStatus = "synced" | "pending" | "failed";

export interface LocalProduct {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  category?: string;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  reorderLevel: number;
  updatedAt: number;
  syncStatus: SyncStatus;
}

export interface LocalSale {
  id: string;
  reference: string;
  items: { productId: string; name: string; unitPrice: number; quantity: number }[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMethod: string;
  createdAt: number;
  syncStatus: SyncStatus;
}

export interface QueueItem {
  id: string; // client-generated uuid
  entity: "product" | "sale" | "inventory" | "expense";
  operation: "create" | "update" | "delete";
  payload: unknown;
  attempts: number;
  state: SyncStatus;
  createdAt: number;
}

export class CanadasVenturesDB extends Dexie {
  products!: Table<LocalProduct, string>;
  sales!: Table<LocalSale, string>;
  queue!: Table<QueueItem, string>;

  constructor() {
    // Keep the original storage name so data already saved on devices is still found.
    super("businessflow");
    this.version(1).stores({
      products: "id, sku, syncStatus, updatedAt",
      sales: "id, reference, syncStatus, createdAt",
      queue: "id, entity, state, createdAt",
    });
  }
}

// Lazily instantiated so it never runs during SSR.
let _db: CanadasVenturesDB | null = null;
export function getDB(): CanadasVenturesDB {
  if (typeof window === "undefined") {
    throw new Error("getDB() must only be called in the browser");
  }
  if (!_db) _db = new CanadasVenturesDB();
  return _db;
}
