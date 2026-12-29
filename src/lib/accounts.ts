// Shapes of customer and supplier accounts as the API returns them.
// Amounts owed are never stored: the server works them out from the opening
// figures, orders and payments in the database, so every user sees the same.

export interface CustomerAccount {
  id: string;
  name: string;
  phone: string;
  email: string;
  totalSpent: number;
  orders: number;
  creditBalance: number; // what the customer owes the shop now
  balance?: number; // the same, but below zero when they have paid in advance
  collected: number; // everything they've paid towards it
  waiting?: boolean; // added at the till and not sent yet
}

export interface CustomerPayment {
  id: string;
  date: string; // ISO date-time
  amount: number;
  method: string | null;
  recordedBy: string;
  waiting?: boolean; // still on this device only
}

export interface CustomerPurchase {
  id: string;
  reference: string;
  date: string; // ISO date-time
  items: number;
  total: number;
  // Everything a receipt needs, so one can be printed again later.
  subtotal: number;
  discount: number;
  tax: number;
  paid: number; // at the time of sale; the rest went on their account
  method: string | null;
  cashier: string;
  lines: { name: string; quantity: number; unitPrice: number }[];
  waiting?: boolean;
}

/** One line of what makes up a customer's balance: money owed is positive, money paid is negative. */
export interface StatementLine {
  date: string | null; // ISO
  label: string;
  amount: number;
}

const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const LONGEST_STATEMENT = 25;

/**
 * The lines that explain today's balance: everything since the customer last owed
 * nothing. They always add up to the balance. Very long ones start with the
 * earlier lines rolled into one.
 */
export function statementOf(events: StatementLine[]): StatementLine[] {
  let running = 0;
  let from = 0;
  let carried = 0;
  events.forEach((e, i) => {
    running = cents(running + e.amount);
    if (running <= 0) {
      from = i + 1;
      carried = running;
    }
  });
  let lines = events.slice(from);
  let label = "Paid in advance";
  if (lines.length > LONGEST_STATEMENT) {
    const cut = lines.length - (LONGEST_STATEMENT - 1);
    carried = cents(carried + lines.slice(0, cut).reduce((a, l) => a + l.amount, 0));
    lines = lines.slice(cut);
    if (carried > 0) label = "Balance brought forward";
  }
  return carried !== 0 ? [{ date: null, label, amount: carried }, ...lines] : lines;
}

export interface CustomerDetail {
  customer: CustomerAccount;
  payments: CustomerPayment[];
  purchases: CustomerPurchase[];
  statement?: StatementLine[];
}

export type OrderStatus = "Ordered" | "Received";

export interface OrderLine {
  productId?: string;
  name: string;
  quantity: number;
  unitCost: number;
}

export interface SupplierOrder {
  id: string;
  number: string; // PO-1044
  date: string; // YYYY-MM-DD the order was placed
  status: OrderStatus;
  lines: OrderLine[];
  total: number;
  paid: number;
  expectedDate?: string;
  receivedDate?: string;
  reference?: string;
  notes?: string;
  waiting?: boolean; // some of this is still on this device only
}

export interface SupplierPayment {
  id: string;
  date: string; // ISO date-time
  amount: number;
  orderNumber: string | null;
  method: string | null;
  waiting?: boolean;
}

export interface SupplierAccount {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  categories: string[];
  rating: number;
  onTimePct: number;
  outstanding: number; // what we owe them now
  lastOrder: string; // YYYY-MM-DD, or "—"
}

export interface SuppliersData {
  suppliers: SupplierAccount[];
  orders: Record<string, SupplierOrder[]>; // supplierId -> newest first
  payments: Record<string, SupplierPayment[]>; // supplierId -> newest first
}

export const PAY_METHODS = ["Cash", "Mobile Money", "Bank transfer", "Cheque"];
