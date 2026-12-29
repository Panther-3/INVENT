// Server-side helpers for documents (used by the API routes only).
import { DOCUMENT_CATEGORIES, folderLimit, type DocumentCategory, type DocumentInfo } from "@/lib/documents";

/** Limits a document query to the folders a role may open. */
export function inFolders(role: string): { category?: { in: DocumentCategory[] } } {
  const only = folderLimit(role);
  return only ? { category: { in: [...only] } } : {};
}

export const listSelect = {
  id: true,
  name: true,
  category: true,
  mimeType: true,
  size: true,
  createdAt: true,
  uploadedBy: { select: { name: true } },
} as const;

type Row = { id: string; name: string; category: string; mimeType: string; size: number; createdAt: Date; uploadedBy: { name: string } };

export const toInfo = (d: Row): DocumentInfo => ({
  id: d.id,
  name: d.name,
  category: (DOCUMENT_CATEGORIES as readonly string[]).includes(d.category) ? (d.category as DocumentCategory) : "Other",
  mimeType: d.mimeType,
  size: d.size,
  uploadedBy: d.uploadedBy.name,
  createdAt: d.createdAt.toISOString(),
});

/** Keep a readable file name: no folders, no control characters. */
export function cleanName(raw: string) {
  const base = raw.split(/[\\/]/).pop() ?? "";
  return base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200);
}

/** Content-Disposition that keeps non-English names (and dashes like "—") intact. */
export function disposition(kind: "inline" | "attachment", name: string) {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
