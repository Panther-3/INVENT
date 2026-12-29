// Rules for company documents, shared by the Documents page and the API.
import type { Role } from "@/types";

export const DOCUMENT_CATEGORIES = ["Receipts", "Invoices", "Policies", "Technical Manuals", "Contracts", "Other"] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

/** The folders each role may open. The server applies this too, so it can't be got around. */
const LIMITED: Partial<Record<Role, readonly DocumentCategory[]>> = {
  CASHIER: ["Receipts", "Technical Manuals"],
};
export const foldersFor = (role?: Role | string | null): readonly DocumentCategory[] =>
  LIMITED[role as Role] ?? DOCUMENT_CATEGORIES;
/** For database queries: undefined when the role sees everything. */
export const folderLimit = (role?: Role | string | null) => LIMITED[role as Role];

/**
 * Receipts the app saves by itself have ids that start with this. They are the
 * shop's record of what was sold and paid, so nobody can rename or delete them.
 */
export const RECEIPT_ID = "receipt-";
export const isSavedReceipt = (id: string) => id.startsWith(RECEIPT_ID);

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB per file

/** File types that can be uploaded, by extension, with the type they're served as. */
export const DOCUMENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  txt: "text/plain",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

export const ACCEPT_ATTR = Object.keys(DOCUMENT_TYPES).map((e) => `.${e}`).join(",");

/** Types the browser can show inside the app. Everything else is downloaded. */
export const PREVIEWABLE = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"]);

export const extOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

/** Why a file can't be uploaded, or null when it's fine. */
export function uploadProblem(name: string, size: number): string | null {
  if (!DOCUMENT_TYPES[extOf(name)]) return "This file type isn't allowed.";
  if (size <= 0) return "The file is empty.";
  if (size > MAX_DOCUMENT_BYTES) return "Larger than 10 MB.";
  return null;
}

/** A document as listed by GET /api/documents (contents not included). */
export interface DocumentInfo {
  id: string;
  name: string;
  category: DocumentCategory;
  mimeType: string;
  size: number;
  uploadedBy: string;
  createdAt: string; // ISO
}

/** What GET /api/documents returns. A busy shop has thousands of receipts, so only the newest are listed. */
export interface DocumentList {
  documents: DocumentInfo[];
  /** Every receipt the app has saved, listed or not. */
  receipts: { count: number; bytes: number };
  /** Receipts of older sales are still being made. */
  preparing: boolean;
}
