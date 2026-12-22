"use client";

import { useMemo, useRef, useState } from "react";
import {
  Upload,
  Search,
  Download,
  Trash2,
  FileText,
  FolderOpen,
  ArrowUpDown,
  Info,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  useDocumentsStore,
  getBlobUrl,
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
} from "@/store/documents-store";
import { useAuthStore } from "@/store/auth-store";
import { useNotificationsStore } from "@/store/notifications-store";
import { canManageDocuments } from "@/lib/roles";
import { formatBytes, cn } from "@/lib/utils";

type SortKey = "name" | "date" | "size";
const EXT_TONE: Record<string, string> = {
  pdf: "bg-destructive/10 text-destructive",
  doc: "bg-brand/10 text-brand",
  docx: "bg-brand/10 text-brand",
  xls: "bg-success/10 text-success",
  xlsx: "bg-success/10 text-success",
  png: "bg-warning/10 text-warning",
  jpg: "bg-warning/10 text-warning",
  jpeg: "bg-warning/10 text-warning",
};

export default function DocumentsPage() {
  const role = useAuthStore((s) => s.user?.role);
  const uploader = useAuthStore((s) => s.user?.name ?? "Unknown");
  const notifyAdd = useNotificationsStore((s) => s.add);
  const canManage = canManageDocuments(role);

  const { files, addFiles, remove } = useDocumentsStore();
  const [folder, setFolder] = useState<"All" | DocumentCategory>("All");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const inputRef = useRef<HTMLInputElement>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = files.filter(
      (f) => (folder === "All" || f.category === folder) && (!q || f.name.toLowerCase().includes(q))
    );
    return [...list].sort((a, b) => {
      const dir = sortDir === "asc" ? 1 : -1;
      if (sortKey === "size") return (a.size - b.size) * dir;
      if (sortKey === "name") return a.name.localeCompare(b.name) * dir;
      return a.date.localeCompare(b.date) * dir;
    });
  }, [files, folder, query, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (key === sortKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  }

  function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files?.length) return;
    const count = e.target.files.length;
    const firstName = e.target.files[0].name;
    addFiles(e.target.files, folder === "All" ? "Other" : folder, uploader);
    notifyAdd({
      kind: "document",
      title: count > 1 ? `${count} documents uploaded` : "Document uploaded",
      body: count > 1 ? `${firstName} and ${count - 1} more` : firstName,
      href: "/documents",
    });
    e.target.value = "";
  }

  function download(id: string, name: string) {
    const url = getBlobUrl(id);
    if (!url) {
      alert("This file's contents aren't available in the browser (sample or uploaded in a previous session). Connect server storage to enable downloads.");
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
          <p className="text-sm text-muted-foreground">
            Company files — invoices, policies, manuals, and contracts.
          </p>
        </div>
        {canManage && (
          <>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.gif"
              onChange={onUpload}
              className="hidden"
            />
            <Button size="sm" onClick={() => inputRef.current?.click()}>
              <Upload className="size-4" /> Upload files
            </Button>
          </>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
        {/* Folders */}
        <nav className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {(["All", ...DOCUMENT_CATEGORIES] as const).map((c) => {
            const count = c === "All" ? files.length : files.filter((f) => f.category === c).length;
            const active = c === folder;
            return (
              <button
                key={c}
                onClick={() => setFolder(c)}
                className={cn(
                  "flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors lg:w-full",
                  active ? "bg-brand/10 text-brand" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <span className="flex items-center gap-2">
                  <FolderOpen className="size-[18px]" /> {c}
                </span>
                <span className="text-xs tabular-nums">{count}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 space-y-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by filename…"
              className="h-9 w-full rounded-lg border border-input bg-muted/40 pl-9 pr-3 text-sm outline-none focus:border-brand focus:bg-background"
            />
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-5 py-3 font-medium">
                      <button onClick={() => toggleSort("name")} className="inline-flex items-center gap-1 hover:text-foreground">
                        Name <ArrowUpDown className="size-3" />
                      </button>
                    </th>
                    <th className="px-5 py-3 font-medium">Category</th>
                    <th className="px-5 py-3 font-medium">
                      <button onClick={() => toggleSort("size")} className="inline-flex items-center gap-1 hover:text-foreground">
                        Size <ArrowUpDown className="size-3" />
                      </button>
                    </th>
                    <th className="px-5 py-3 font-medium">Uploaded by</th>
                    <th className="px-5 py-3 font-medium">
                      <button onClick={() => toggleSort("date")} className="inline-flex items-center gap-1 hover:text-foreground">
                        Date <ArrowUpDown className="size-3" />
                      </button>
                    </th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((f) => (
                    <tr key={f.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className={cn("flex size-8 items-center justify-center rounded-lg", EXT_TONE[f.ext] ?? "bg-muted text-muted-foreground")}>
                            <FileText className="size-4" />
                          </div>
                          <span className="font-medium">{f.name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3"><Badge variant="muted">{f.category}</Badge></td>
                      <td className="px-5 py-3 tabular-nums text-muted-foreground">{formatBytes(f.size)}</td>
                      <td className="px-5 py-3 text-muted-foreground">{f.uploader}</td>
                      <td className="px-5 py-3 text-muted-foreground">{f.date}</td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => download(f.id, f.name)}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label="Download"
                          >
                            <Download className="size-4" />
                          </button>
                          {canManage && (
                            <button
                              onClick={() => { if (confirm(`Delete "${f.name}"?`)) remove(f.id); }}
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                              aria-label="Delete"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {visible.length === 0 && (
                    <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No documents here yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <p>
              {canManage
                ? "You can upload and delete. Files you upload are held in the browser for this session so you can download them back; "
                : "You can view and download. Uploading and deleting is limited to owners and managers. "}
              production storage (server or S3) isn&apos;t wired up yet, so contents don&apos;t persist across sessions — only the file list does.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}