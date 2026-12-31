"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Upload,
  Download,
  Trash2,
  FileText,
  FileImage,
  FileSpreadsheet,
  File as FileIcon,
  FolderOpen,
  ArrowUpDown,
  Info,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  ExternalLink,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { FromLink } from "@/components/shared/from-link";
import { QueryState } from "@/components/shared/query-state";
import { CloseNote, NoMatches, SearchInput } from "@/components/shared/search-input";
import { usePaused, useSearch } from "@/hooks/use-search";
import { documentText } from "@/lib/searchable";
import { uploadDocument, useDocuments, useOlderReceipts, useRefreshDocuments } from "@/hooks/use-documents";
import { useAuthStore } from "@/store/auth-store";
import { useNotificationsStore } from "@/store/notifications-store";
import { can } from "@/lib/permissions";
import { send } from "@/lib/http";
import { newId } from "@/lib/outbox";
import { formatDay, toInputValue } from "@/lib/date-range";
import {
  ACCEPT_ATTR,
  DOCUMENT_CATEGORIES,
  PREVIEWABLE,
  extOf,
  foldersFor,
  isSavedReceipt,
  uploadProblem,
  type DocumentCategory,
  type DocumentInfo,
} from "@/lib/documents";
import { formatBytes, cn } from "@/lib/utils";

type SortKey = "name" | "date" | "size";
type Folder = "All" | DocumentCategory;

const EMPTY: DocumentInfo[] = [];
const PAGE = 50; // rows shown at a time
const dayOf = (iso: string) => formatDay(toInputValue(new Date(iso)));
const fileUrl = (id: string, download = false) => `/api/documents/${encodeURIComponent(id)}${download ? "?download=1" : ""}`;

function typeLook(name: string) {
  const ext = extOf(name);
  if (ext === "pdf") return { icon: FileText, tone: "bg-destructive/10 text-destructive" };
  if (["doc", "docx", "txt"].includes(ext)) return { icon: FileText, tone: "bg-brand/10 text-brand" };
  if (["xls", "xlsx", "csv"].includes(ext)) return { icon: FileSpreadsheet, tone: "bg-success/10 text-success" };
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) return { icon: FileImage, tone: "bg-warning/10 text-warning" };
  return { icon: FileIcon, tone: "bg-muted text-muted-foreground" };
}

interface PendingUpload {
  key: string; // also the document id, so a retry never saves twice
  file: File;
  problem: string | null;
  state: "ready" | "uploading" | "done" | "failed";
  progress: number;
  error?: string;
}

export default function DocumentsPage() {
  const canManage = useAuthStore((s) => can(s.user?.role, "documents:manage"));
  const notify = useNotificationsStore((s) => s.add);
  const { data, error, refetch, isPending } = useDocuments();
  const refresh = useRefreshDocuments();
  const role = useAuthStore((s) => s.user?.role);
  const folders = foldersFor(role);
  // The server only sends what this role may see; this also covers a list saved on the device earlier.
  const listed = useMemo(() => (data?.documents ?? EMPTY).filter((f) => foldersFor(role).includes(f.category)), [data, role]);

  const [folder, setFolder] = useState<Folder>("All");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [openId, setOpenId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [uploadFolder, setUploadFolder] = useState<DocumentCategory>("Other");
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [folder, query, sortKey, sortDir]);

  // Only the newest receipts are listed. A search also looks through the older ones.
  const search = usePaused(query.trim(), 300);
  // A search result points to one document.
  const fromLink = useCallback((get: (key: string) => string | null) => {
    setFolder("All");
    setQuery(get("q") ?? "");
    setOpenId(get("open"));
  }, []);
  const listedReceipts = useMemo(() => listed.filter((f) => isSavedReceipt(f.id)), [listed]);
  const unlisted = Math.max(0, (data?.receipts.count ?? 0) - listedReceipts.length);
  const older = useOlderReceipts(search, unlisted > 0 && (folder === "All" || folder === "Receipts"));
  const files = useMemo(() => {
    if (!query.trim() || !older.data) return listed;
    const known = new Set(listed.map((f) => f.id));
    return [...listed, ...older.data.filter((f) => !known.has(f.id))];
  }, [listed, older.data, query]);

  const inFolder = useMemo(() => (folder === "All" ? files : files.filter((f) => f.category === folder)), [files, folder]);
  const { items: matching, close } = useSearch(inFolder, query, documentText);
  const visible = useMemo(() => {
    return [...matching].sort((a, b) => {
      const dir = sortDir === "asc" ? 1 : -1;
      if (sortKey === "size") return (a.size - b.size) * dir;
      if (sortKey === "name") return a.name.localeCompare(b.name) * dir;
      return a.createdAt.localeCompare(b.createdAt) * dir;
    });
  }, [matching, sortKey, sortDir]);

  const sizeOf = (list: DocumentInfo[]) => list.reduce((s, f) => s + f.size, 0);
  const total = listed.length + unlisted;
  const totalSize = sizeOf(listed) - sizeOf(listedReceipts) + (data?.receipts.bytes ?? 0);
  const opened = files.find((f) => f.id === openId) ?? null;

  function toggleSort(key: SortKey) {
    if (key === sortKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  }

  function choose(list: FileList | File[]) {
    const picked = Array.from(list);
    if (picked.length === 0) return;
    setUploadFolder(folder === "All" ? "Other" : folder);
    setPending((prev) => [
      // Keep anything still waiting from before; drop finished rows.
      ...prev.filter((p) => p.state !== "done"),
      ...picked.map((file) => ({
        key: newId(),
        file,
        problem: uploadProblem(file.name, file.size),
        state: "ready" as const,
        progress: 0,
      })),
    ]);
  }

  const patchUpload = (key: string, v: Partial<PendingUpload>) =>
    setPending((prev) => prev.map((p) => (p.key === key ? { ...p, ...v } : p)));

  async function startUpload() {
    const queue = pending.filter((p) => !p.problem && (p.state === "ready" || p.state === "failed"));
    if (queue.length === 0 || uploading) return;
    setUploading(true);
    const saved: string[] = [];
    for (const p of queue) {
      patchUpload(p.key, { state: "uploading", progress: 0, error: undefined });
      try {
        const doc = await uploadDocument(p.file, p.key, uploadFolder, (f) => patchUpload(p.key, { progress: f }));
        patchUpload(p.key, { state: "done", progress: 1 });
        saved.push(doc.name);
      } catch (e) {
        patchUpload(p.key, { state: "failed", error: (e as Error).message });
      }
    }
    setUploading(false);
    await refresh();
    if (saved.length > 0) {
      setFolder(uploadFolder);
      notify({
        kind: "document",
        title: saved.length > 1 ? `${saved.length} documents uploaded` : "Document uploaded",
        body: saved.length > 1 ? `${saved[0]} and ${saved.length - 1} more · ${uploadFolder}` : `${saved[0]} · ${uploadFolder}`,
        href: "/documents",
      });
    }
    // Close the panel when everything went through; keep it open to show what didn't.
    setPending((prev) => (prev.every((p) => p.state === "done") ? [] : prev));
  }

  async function remove(doc: DocumentInfo) {
    if (!confirm(`Delete "${doc.name}"? Everyone will lose access to it.`)) return;
    try {
      await send("DELETE", `/api/documents/${encodeURIComponent(doc.id)}`);
      if (openId === doc.id) setOpenId(null);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      await refresh();
    }
  }

  const ready = pending.filter((p) => !p.problem && p.state !== "done").length;

  return (
    <div
      className="relative space-y-6"
      onDragOver={(e) => {
        if (!canManage || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        if (!canManage) return;
        e.preventDefault();
        setDragging(false);
        choose(e.dataTransfer.files);
      }}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-brand bg-brand/5">
          <p className="flex items-center gap-2 rounded-lg bg-card px-4 py-2 text-sm font-medium shadow">
            <Upload className="size-4 text-brand" /> Drop files to upload
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
          <p className="text-sm text-muted-foreground">{folders.length < DOCUMENT_CATEGORIES.length ? `${folders.join(" and ")}.` : "Company files — receipts, invoices, policies, manuals, and contracts."}</p>
        </div>
        {canManage && (
          <>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ACCEPT_ATTR}
              onChange={(e) => {
                if (e.target.files) choose(e.target.files);
                e.target.value = "";
              }}
              className="hidden"
            />
            <Button size="sm" onClick={() => inputRef.current?.click()}>
              <Upload className="size-4" /> Upload files
            </Button>
          </>
        )}
      </div>

      {/* Upload panel */}
      {pending.length > 0 && (
        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">Upload {pending.length === 1 ? "1 file" : `${pending.length} files`}</p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                Folder
                <select
                  value={uploadFolder}
                  onChange={(e) => setUploadFolder(e.target.value as DocumentCategory)}
                  disabled={uploading}
                  className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus:border-brand"
                >
                  {DOCUMENT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <Button size="sm" variant="outline" onClick={() => setPending([])} disabled={uploading}>Cancel</Button>
              <Button size="sm" onClick={startUpload} disabled={uploading || ready === 0}>
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
                {uploading ? "Uploading…" : `Upload ${ready || ""}`.trim()}
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-border/60 rounded-lg border border-border">
            {pending.map((p) => (
              <li key={p.key} className="flex items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.file.name}</p>
                  <p className={cn("text-xs", p.problem || p.state === "failed" ? "text-destructive" : "text-muted-foreground")}>
                    {p.problem ?? (p.state === "failed" ? p.error : formatBytes(p.file.size))}
                  </p>
                  {p.state === "uploading" && (
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-brand transition-all" style={{ width: `${Math.round(p.progress * 100)}%` }} />
                    </div>
                  )}
                </div>
                {p.state === "done" ? (
                  <CheckCircle2 className="size-4 shrink-0 text-success" aria-label="Uploaded" />
                ) : p.state === "uploading" ? (
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{Math.round(p.progress * 100)}%</span>
                ) : p.problem || p.state === "failed" ? (
                  <AlertCircle className="size-4 shrink-0 text-destructive" aria-label="Problem" />
                ) : null}
                {!uploading && p.state !== "done" && (
                  <button
                    onClick={() => setPending((prev) => prev.filter((x) => x.key !== p.key))}
                    className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label={`Remove ${p.file.name}`}
                  >
                    <X className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {!data ? (
        <QueryState error={isPending ? null : error} onRetry={() => refetch()} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
          {/* Folders */}
          <nav className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
            {(["All", ...folders] as const).map((c) => {
              const count = c === "All" ? total : listed.filter((f) => f.category === c).length + (c === "Receipts" ? unlisted : 0);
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
            <FromLink onLink={fromLink} />
            <SearchInput value={query} onChange={setQuery} placeholder="Search by receipt, customer, name, uploader or date…" className="max-w-sm" />
            <CloseNote show={close && !older.isFetching} query={query} />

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
                      <th className="px-5 py-3 font-medium">Folder</th>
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
                    {visible.slice(0, shown).map((f) => {
                      const { icon: Icon, tone } = typeLook(f.name);
                      return (
                        <tr key={f.id} onClick={() => setOpenId(f.id)} className="cursor-pointer border-b border-border/60 last:border-0 hover:bg-muted/40">
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-3">
                              <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", tone)}>
                                <Icon className="size-4" />
                              </div>
                              <span className="max-w-[22rem] truncate font-medium" title={f.name}>{f.name}</span>
                            </div>
                          </td>
                          <td className="px-5 py-3"><Badge variant="muted">{f.category}</Badge></td>
                          <td className="whitespace-nowrap px-5 py-3 tabular-nums text-muted-foreground">{formatBytes(f.size)}</td>
                          <td className="whitespace-nowrap px-5 py-3 text-muted-foreground">{f.uploadedBy}</td>
                          <td className="whitespace-nowrap px-5 py-3 text-muted-foreground">{dayOf(f.createdAt)}</td>
                          <td className="px-5 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <a
                                href={fileUrl(f.id, true)}
                                download={f.name}
                                onClick={(e) => e.stopPropagation()}
                                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                aria-label={`Download ${f.name}`}
                              >
                                <Download className="size-4" />
                              </a>
                              {canManage && !isSavedReceipt(f.id) && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); remove(f); }}
                                  className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                  aria-label={`Delete ${f.name}`}
                                >
                                  <Trash2 className="size-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {visible.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-5 py-14 text-center text-muted-foreground">
                          {total === 0
                            ? canManage
                              ? "No documents yet. Upload files or drag them onto this page."
                              : "No documents yet."
                            : query
                              ? older.isFetching || search !== query.trim()
                                ? "Searching older receipts…"
                                : <NoMatches query={query} what={folder === "All" ? "documents" : `files in ${folder}`} onClear={() => { setQuery(""); setFolder("All"); }} />
                              : "This folder is empty."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            {visible.length > shown && (
              <div className="flex justify-center">
                <Button variant="outline" size="sm" onClick={() => setShown((n) => n + PAGE)}>
                  Show more ({visible.length - shown} left)
                </Button>
              </div>
            )}

            <div className="flex items-start gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              <p>
                {total} {total === 1 ? "document" : "documents"} · {formatBytes(totalSize)}. Files are stored in
                the shop&apos;s database. Every sale and customer payment saves its receipt here as a PDF once it reaches the server;
                those can&apos;t be renamed or deleted.{" "}
                {unlisted > 0 && `The newest ${listedReceipts.length} receipts are listed: search to find any of the other ${unlisted}. `}
                {data.preparing && "Receipts of earlier sales are still being made. "}
                Cashiers see only {foldersFor("CASHIER").join(" and ")}. Up to 10 MB per file.
                {!canManage && " Uploading, renaming and deleting is limited to owners and managers."}
              </p>
            </div>
          </div>
        </div>
      )}

      <DocumentViewer doc={opened} canManage={canManage} onClose={() => setOpenId(null)} onDelete={remove} />
    </div>
  );
}

function DocumentViewer({
  doc,
  canManage,
  onClose,
  onDelete,
}: {
  doc: DocumentInfo | null;
  canManage: boolean;
  onClose: () => void;
  onDelete: (doc: DocumentInfo) => void;
}) {
  const refresh = useRefreshDocuments();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [loaded, setLoaded] = useState(false);

  const docId = doc?.id;
  const docName = doc?.name;
  useEffect(() => {
    setName(docName ?? "");
    setError("");
    setSaved("");
  }, [docId, docName]);
  useEffect(() => setLoaded(false), [docId]);

  async function save(patch: { name?: string; category?: DocumentCategory }) {
    if (!doc) return;
    setSaving(true);
    setError("");
    setSaved("");
    try {
      await send("PATCH", `/api/documents/${encodeURIComponent(doc.id)}`, patch);
      await refresh();
      setSaved(patch.category ? `Moved to ${patch.category}.` : "Renamed.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const receipt = !!doc && isSavedReceipt(doc.id);
  const previewable = !!doc && PREVIEWABLE.has(doc.mimeType);
  const isImage = !!doc && doc.mimeType.startsWith("image/");

  return (
    <Drawer
      open={!!doc}
      onClose={onClose}
      size="lg"
      title={doc?.name}
      subtitle={doc ? `${doc.category} · ${formatBytes(doc.size)} · ${receipt ? "saved by the app for" : "uploaded by"} ${doc.uploadedBy} on ${dayOf(doc.createdAt)}` : undefined}
      footer={
        doc ? (
          <div className="flex flex-wrap gap-2">
            <a
              href={fileUrl(doc.id, true)}
              download={doc.name}
              className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-md bg-brand px-4 text-sm font-medium text-brand-foreground hover:bg-brand/90"
            >
              <Download className="size-4" /> Download
            </a>
            {canManage && !receipt && (
              <Button variant="outline" onClick={() => onDelete(doc)}>
                <Trash2 className="size-4" /> Delete
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      {doc && (
        <div className="space-y-5">
          {/* Preview */}
          {previewable ? (
            <div className="space-y-1.5">
              <div className="relative overflow-hidden rounded-lg border border-border bg-muted/30">
                {!loaded && (
                  <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
                    <Loader2 className="mr-2 size-4 animate-spin" /> Loading preview…
                  </div>
                )}
                {isImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={doc.id}
                    src={fileUrl(doc.id)}
                    alt={doc.name}
                    onLoad={() => setLoaded(true)}
                    onError={() => setLoaded(true)}
                    className="mx-auto max-h-[60vh] w-auto object-contain"
                  />
                ) : (
                  <iframe key={doc.id} src={fileUrl(doc.id)} title={doc.name} onLoad={() => setLoaded(true)} className="h-[60vh] w-full bg-white" />
                )}
              </div>
              <a
                href={fileUrl(doc.id)}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <ExternalLink className="size-3" /> Open in a new tab
              </a>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-10 text-center">
              {(() => {
                const { icon: Icon, tone } = typeLook(doc.name);
                return (
                  <div className={cn("flex size-12 items-center justify-center rounded-xl", tone)}>
                    <Icon className="size-6" />
                  </div>
                );
              })()}
              <p className="text-sm font-medium">No preview for .{extOf(doc.name) || "file"} files</p>
              <p className="text-xs text-muted-foreground">Download it to open it in the program it belongs to (Word, Excel…).</p>
            </div>
          )}

          {/* Details */}
          {canManage && !receipt && (
            <div className="space-y-3 rounded-lg border border-border p-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Name</span>
                <div className="flex gap-2">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={200}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-brand"
                  />
                  <Button
                    variant="outline"
                    onClick={() => save({ name })}
                    disabled={saving || !name.trim() || name.trim() === doc.name}
                  >
                    Rename
                  </Button>
                </div>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Folder</span>
                <select
                  value={doc.category}
                  onChange={(e) => save({ category: e.target.value as DocumentCategory })}
                  disabled={saving}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-brand sm:max-w-xs"
                >
                  {DOCUMENT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              {(error || saved) && <p className={cn("text-xs", error ? "text-destructive" : "text-success")}>{error || saved}</p>}
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}
