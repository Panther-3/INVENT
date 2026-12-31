export type Role =
  | "SUPER_ADMIN"
  | "BUSINESS_OWNER"
  | "MANAGER"
  | "CASHIER"
  | "ACCOUNTANT";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  businessId: string;
  businessName: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  reorderLevel: number;
  barcode?: string | null; // as printed on the pack
  // Catalogue fields (from the imported Excel sources)
  brand?: string | null;
  subCategory?: string | null;
  specifications?: string | null;
  unitOfMeasure?: string | null;
  packaging?: string | null;
  department?: string | null;
  source?: string | null;
  // Price & stock aren't in the source files; false until a user sets them.
  priced?: boolean;
  stockKnown?: boolean;
}

export interface CartLine {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
}
