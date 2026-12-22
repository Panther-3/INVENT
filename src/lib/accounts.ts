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
  collected: number; // everything they've paid towards it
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
}

export interface CustomerDetail {
  customer: CustomerAccount;
  payments: CustomerPayment[];
  purchases: CustomerPurchase[];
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
