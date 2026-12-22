// Returns as every device sees them (GET /api/returns).

export const RETURN_REASONS = ["Faulty", "Disliked", "Wrong item", "Expired", "Other"] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];
export const REFUND_METHODS = ["Cash", "Mobile Money", "Card", "Store credit"] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];

export interface ReturnLine {
  name: string;
  quantity: number;
  unitPrice: number; // refunded per unit
  reason: string;
  restock: boolean; // went back into sellable stock
}

export interface ReturnRecord {
  id: string;
  at: string; // ISO
  reference: string | null; // the original receipt
  customer: string | null;
  method: string;
  recordedBy: string;
  refundTotal: number;
  lines: ReturnLine[];
}

/** A short number to read out. The same on every device, because it comes from the record's own id. */
export const returnNumber = (id: string) => `RET-${id.slice(-6).toUpperCase()}`;

/** Receipts are typed by hand: ignore case and spaces. */
export const sameReceipt = (a?: string | null, b?: string | null) => {
  const plain = (s?: string | null) => (s ?? "").replace(/\s+/g, "").toUpperCase();
  return plain(a) !== "" && plain(a) === plain(b);
};
