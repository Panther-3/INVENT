// What GET /api/my-sales returns: one cashier's own takings.

export interface MySale {
  id: string;
  reference: string;
  at: string; // ISO
  method: string | null; // how the paid part was paid
  itemCount: number;
  total: number; // tax included, as on the receipt
  paid?: number; // the rest went on the customer's account; missing in older saved figures
  // For printing the receipt again. Also missing in older saved figures.
  customer?: { id: string; name: string; phone?: string } | null;
  subtotal?: number;
  discount?: number;
  tax?: number;
  lines?: { name: string; quantity: number; unitPrice: number }[];
}

export interface MySalesData {
  /** The shop's date these figures are for, so yesterday's saved copy is never shown as today's. */
  day: string; // YYYY-MM-DD
  today: MySale[]; // newest first
  month: { amount: number; count: number };
  /** Cash that moved outside sales today. */
  cashRefunds: number;
  cashRepayments: number; // credit customers paying what they owe
}
