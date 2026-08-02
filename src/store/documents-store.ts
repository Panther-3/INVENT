"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export const DOCUMENT_CATEGORIES = [
  "Invoices",
  "Policies",
  "Technical Manuals",
  "Contracts",
  "Other",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export interface DocFile {
  id: string;
  name: string;
  category: DocumentCategory;
  size: number;
  ext: string;
  uploader: string;
  date: string; // ISO
  hasBlob: boolean; // true only for files uploaded this session
}

// Actual file bytes live here for the session only — NOT persisted (a real
// build would upload to a server / S3 and stream downloads from there).
const blobs = new Map<string, Blob>();

export function getBlobUrl(id: string): string | null {
  const b = blobs.get(id);
  return b ? URL.createObjectURL(b) : null;
}

const SEED: DocFile[] = [
  { id: "d1", name: "Supplier Invoice — AutoParts Ghana (June).pdf", category: "Invoices", size: 184_320, ext: "pdf", uploader: "Demo Owner", date: "2024-06-09", hasBlob: false },
  { id: "d2", name: "Returns & Refund Policy.pdf", category: "Policies", size: 96_256, ext: "pdf", uploader: "Demo Owner", date: "2024-05-20", hasBlob: false },
  { id: "d3", name: "Staff Handbook.docx", category: "Policies", size: 245_760, ext: "docx", uploader: "Akosua Boateng", date: "2024-04-11", hasBlob: false },
  { id: "d4", name: "Brake System Fitting Guide.pdf", category: "Technical Manuals", size: 1_538_048, ext: "pdf", uploader: "Yaw Owusu", date: "2024-03-28", hasBlob: false },
  { id: "d5", name: "Supplier Agreement — Kumasi Spare Parts.pdf", category: "Contracts", size: 312_320, ext: "pdf", uploader: "Demo Owner", date: "2024-02-15", hasBlob: false },
  { id: "d6", name: "Q2 Stock Count.xlsx", category: "Other", size: 71_680, ext: "xlsx", uploader: "Efua Sarpong", date: "2024-06-30", hasBlob: false },
];

interface DocumentsState {
  files: DocFile[];
  addFiles: (files: FileList | File[], category: DocumentCategory, uploader: string) => void;
  remove: (id: string) => void;
}

export const useDocumentsStore = create<DocumentsState>()(
  persist(
    (set) => ({
      files: SEED,
      addFiles: (files, category, uploader) =>
        set((state) => {
          const incoming: DocFile[] = Array.from(files).map((f) => {
            const id = `d${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            blobs.set(id, f);
            const ext = f.name.split(".").pop()?.toLowerCase() ?? "file";
            return {
              id,
              name: f.name,
              category,
              size: f.size,
              ext,
              uploader,
              date: new Date().toISOString().slice(0, 10),
              hasBlob: true,
            };
          });
          return { files: [...incoming, ...state.files] };
        }),
      remove: (id) =>
        set((state) => {
          blobs.delete(id);
          return { files: state.files.filter((f) => f.id !== id) };
        }),
    }),
    {
      name: "businessflow-documents",
      // Persist metadata only; blobs cannot be serialised to localStorage.
      partialize: (s) => ({ files: s.files.map((f) => ({ ...f, hasBlob: false })) }),
    }
  )
);
