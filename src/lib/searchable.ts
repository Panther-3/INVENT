// What can be searched in each kind of record. Every page uses these, so the
// same words find the same things everywhere.
import type { CustomerAccount, SupplierAccount, SupplierOrder } from "@/lib/accounts";
import type { DocumentInfo } from "@/lib/documents";
import type { FinanceTransaction } from "@/lib/finance";
import { returnNumber, type ReturnRecord } from "@/lib/returns";
import { onCredit, paidHow } from "@/lib/sales";
import { paymentNumber, type FoundExpense, type FoundPayment, type FoundSale, type Searchable } from "@/lib/search";
import type { Product } from "@/types";

export const productText = (p: Product): Searchable => ({
  names: [p.name, p.brand, p.category, p.subCategory],
  codes: [p.sku, p.barcode],
  other: [p.specifications, p.packaging, p.unitOfMeasure],
});

export const customerText = (c: CustomerAccount): Searchable => ({
  names: [c.name],
  phones: [c.phone],
  other: [c.email],
  amounts: [c.creditBalance > 0 ? c.creditBalance : null],
});

export const supplierText = (s: SupplierAccount): Searchable => ({
  names: [s.name, s.contactName, ...s.categories],
  phones: [s.phone],
  other: [s.email, s.address],
  amounts: [s.outstanding > 0 ? s.outstanding : null],
});

export type OrderRow = SupplierOrder & { supplierId: string; supplierName: string };
export const orderText = (o: OrderRow): Searchable => ({
  names: [o.supplierName, ...o.lines.map((l) => l.name)],
  codes: [o.number, o.reference],
  other: [o.notes, o.status, o.total - (o.paid ?? 0) > 0 ? "unpaid" : "paid"],
  amounts: [o.total],
  dates: [o.date, o.expectedDate, o.receivedDate],
});

export const documentText = (d: DocumentInfo): Searchable => ({
  names: [d.name, d.category],
  other: [d.uploadedBy],
  dates: [d.createdAt],
});

export const returnText = (r: ReturnRecord): Searchable => ({
  names: [r.customer, ...r.lines.map((l) => l.name)],
  codes: [returnNumber(r.id), r.reference],
  other: [r.method, r.recordedBy, ...r.lines.map((l) => l.reason)],
  amounts: [r.refundTotal],
  dates: [r.at],
});

export const saleText = (s: FoundSale): Searchable => ({
  names: [s.customer?.name, ...s.lines.map((l) => l.name)],
  codes: [s.reference],
  phones: [s.customer?.phone],
  other: [s.cashier, paidHow(s.method ?? "", s.total, s.paid)],
  amounts: [s.total, onCredit(s.total, s.paid) || null],
  dates: [s.at],
});

export const paymentText = (p: FoundPayment): Searchable => ({
  names: [p.party],
  codes: [paymentNumber(p.id), p.reference],
  other: [p.method, "payment"],
  amounts: [p.amount],
  dates: [p.at],
});

export const expenseText = (e: FoundExpense): Searchable => ({
  names: [e.description, e.category],
  other: [e.method, "expense"],
  amounts: [e.amount],
  dates: [e.at],
});

export const transactionText = (t: FinanceTransaction): Searchable => ({
  names: [t.description, t.category],
  other: [t.method],
  amounts: [t.amount],
  dates: [t.at],
});

export const personText = (u: { name: string; email: string; role: string; isActive: boolean }): Searchable => ({
  names: [u.name, u.role === "BUSINESS_OWNER" ? "owner" : u.role === "SUPER_ADMIN" ? "admin" : u.role],
  other: [u.email, u.isActive ? "active" : "disabled"],
});
