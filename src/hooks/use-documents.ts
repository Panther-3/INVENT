"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth-store";
import { can } from "@/lib/permissions";
import { getJson } from "@/lib/http";
import type { DocumentInfo } from "@/lib/documents";

export const documentsQuery = (userId?: string) => ({
  queryKey: ["documents", userId],
  queryFn: () => getJson<{ documents: DocumentInfo[] }>("/api/documents").then((d) => d.documents),
});

/** The business's documents, refreshed every 30 seconds and when the window regains focus. */
export function useDocuments() {
  const user = useAuthStore((s) => s.user);
  return useQuery({
    ...documentsQuery(user?.id),
    enabled: can(user?.role, "documents:view"),
    staleTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useRefreshDocuments() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["documents"] });
}

/** Upload one file, reporting progress (0–1). Resolves with the saved document. */
export function uploadDocument(
  file: File,
  id: string,
  category: string,
  onProgress: (fraction: number) => void
): Promise<DocumentInfo> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let data: { document?: DocumentInfo; error?: string } | null = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300 && data?.document) resolve(data.document);
      else reject(new Error(data?.error ?? `Upload failed (error ${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error("Can't reach the server. Check the connection and try again."));
    const form = new FormData();
    form.append("id", id);
    form.append("category", category);
    form.append("file", file);
    xhr.send(form);
  });
}
