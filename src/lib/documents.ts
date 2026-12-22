// Rules for company documents, shared by the Documents page and the API.

export const DOCUMENT_CATEGORIES = ["Invoices", "Policies", "Technical Manuals", "Contracts", "Other"] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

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
