// The language devices and the server use to exchange changes. Shared by both.

export type OpType =
  | "sale"
  | "return"
  | "expense"
  | "payment"
  | "statement" // a receipt for an outstanding balance was printed
  | "order.create"
  | "order.receive"
  | "product.create"
  | "product.update"
  | "product.delete";

export interface SyncOp {
  id: string; // made by the device; the server applies each id once
  type: OpType;
  createdAt: string; // when it happened on the device
  by?: string; // who made it, when a manager sends it for them
  payload: Record<string, unknown>;
}

/** An edit the server didn't take because someone else had changed that field first. */
export interface EditConflict {
  product: string;
  field: string;
  yours: string;
  kept: string;
}

export interface SyncResult {
  id: string;
  // failed: the database couldn't store it this time; the device keeps it and tries again
  status: "applied" | "duplicate" | "rejected" | "failed";
  error?: string;
  conflicts?: EditConflict[];
}

export interface SyncResponse {
  results: SyncResult[]; // may stop early when the database becomes unreachable
  products: ServerProduct[]; // current figures of every product these changes touched
}

export interface ServerProduct {
  id: string;
  name: string;
  sku: string;
  barcode: string | null;
  category: string;
  brand: string | null;
  subCategory: string | null;
  specifications: string | null;
  unitOfMeasure: string | null;
  packaging: string | null;
  department: string | null;
  source: string | null;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  reorderLevel: number;
  active: boolean;
}

export const MAX_OPS = 50;

/** Product fields people can edit, with the names to show them by. */
export const PRODUCT_FIELDS = {
  name: "name",
  sku: "SKU",
  barcode: "barcode",
  category: "category",
  brand: "brand",
  subCategory: "sub-category",
  specifications: "specification",
  unitOfMeasure: "unit of measure",
  packaging: "packaging",
  costPrice: "cost price",
  sellingPrice: "selling price",
  reorderLevel: "reorder level",
} as const;
export type ProductField = keyof typeof PRODUCT_FIELDS;
export type FieldValue = string | number | null;
