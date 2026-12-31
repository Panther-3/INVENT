"use client";

import { useCallback, useEffect, useMemo, useRef, useState, Fragment } from "react";
import {
  Plus, Download, Truck, Wallet, ClipboardList, Star,
  Phone, Mail, MapPin, Pencil, Trash2, ChevronRight, PackageCheck, X, Loader2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { Drawer } from "@/components/ui/drawer";
import { FromLink } from "@/components/shared/from-link";
import { QueryState } from "@/components/shared/query-state";
import { CloseNote, NoMatches, SearchInput } from "@/components/shared/search-input";
import { useSearch } from "@/hooks/use-search";
import { orderText, supplierText, type OrderRow } from "@/lib/searchable";
import { useUIStore } from "@/store/ui-store";
import { OfflineNote } from "@/components/suppliers/offline-note";
import { NEW_ORDER, useRefreshAccounts, useSuppliersData } from "@/hooks/use-accounts";
import { useConnected } from "@/hooks/use-connected";
import {
  PAY_METHODS,
  type SupplierAccount as Supplier,
  type SupplierOrder,
  type SupplierPayment,
  type SuppliersData,
} from "@/lib/accounts";
import { useProductsStore } from "@/store/products-store";
import { useNotificationsStore } from "@/store/notifications-store";
import { useAuthStore } from "@/store/auth-store";
import { PurchaseOrderDrawer } from "@/components/suppliers/purchase-order-drawer";
import { newId } from "@/lib/outbox";
import { send, ServerUnreachable } from "@/lib/http";
import { discard, keepForLater, refreshProducts } from "@/lib/offline/sync";
import { can } from "@/lib/permissions";
import { formatDay, toInputValue } from "@/lib/date-range";
import { formatCurrency, formatNumber, cn, downloadCSV } from "@/lib/utils";

type Tab = "directory" | "orders";

// An order's payment state (payments are tied to orders now).
function payState(o: SupplierOrder): { label: string; variant: "muted" | "warning" | "success" } {
  const remaining = o.total - (o.paid ?? 0);
  if (remaining <= 0) return { label: "Paid", variant: "success" };
  if ((o.paid ?? 0) > 0) return { label: "Partly paid", variant: "warning" };
  return { label: "Unpaid", variant: "muted" };
}

// Where the goods are. Orders past their expected date are flagged.
function deliveryState(o: SupplierOrder): { label: string; variant: "muted" | "warning" | "success"; note?: string } {
  if (o.status === "Received") {
    return { label: "Received", variant: "success", note: o.receivedDate ? formatDay(o.receivedDate) : undefined };
  }
  if (o.expectedDate && o.expectedDate < toInputValue(new Date())) {
    return { label: "Overdue", variant: "warning", note: `due ${formatDay(o.expectedDate)}` };
  }
  return { label: "Ordered", variant: "muted", note: o.expectedDate ? `due ${formatDay(o.expectedDate)}` : undefined };
}

const useCanManage = () => useAuthStore((s) => can(s.user?.role, "suppliers:manage"));

/** Mark received / cancel, saved to the database, with a notification for everyone. */
function OrderActions({ supplierName, order }: { supplierName: string; order: SupplierOrder }) {
  const canManage = useCanManage();
  const connected = useConnected();
  const refresh = useRefreshAccounts();
  const notify = useNotificationsStore((s) => s.add);
  const [busy, setBusy] = useState<"" | "receive" | "cancel">("");
  const [error, setError] = useState("");
  if (!canManage || order.status !== "Ordered") return null;
  const cancellable = (order.paid ?? 0) <= 0;

  async function receive() {
    setBusy("receive");
    setError("");
    const date = toInputValue(new Date());
    const later = () => keepForLater("order.receive", { orderId: order.id, date, lines: order.lines });
    try {
      if (!connected || order.waiting) later();
      else {
        try {
          await send("PATCH", `/api/purchase-orders/${order.id}`, { action: "receive", date }, 10_000);
          void refreshProducts(); // the server has put the goods into stock
        } catch (e) {
          // No answer. If it did go through, the server ignores the second one.
          if (!(e instanceof ServerUnreachable)) throw e;
          later();
        }
      }
      notify({
        kind: "order",
        title: "Stock received from supplier",
        body: `${order.number} · ${supplierName} · ${order.lines.length} product${order.lines.length === 1 ? "" : "s"}`,
        href: "/suppliers",
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      void refresh();
      setBusy("");
    }
  }

  async function cancel() {
    if (!confirm(`Cancel ${order.number} from ${supplierName}? ${formatCurrency(order.total)} will come off what you owe them.`)) return;
    setBusy("cancel");
    setError("");
    try {
      // Placed here and never sent: there is nothing on the server to cancel.
      if (order.number === NEW_ORDER && order.waiting) discard(order.id);
      else await send("DELETE", `/api/purchase-orders/${order.id}`);
      notify({ kind: "order", title: "Purchase order cancelled", body: `${order.number} · ${supplierName}`, href: "/suppliers" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      void refresh();
      setBusy("");
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={receive} disabled={!!busy}>
          {busy === "receive" ? <Loader2 className="size-4 animate-spin" /> : <PackageCheck className="size-4" />} Mark as received
        </Button>
        {cancellable && (
          <Button size="sm" variant="outline" onClick={cancel} disabled={!!busy}>
            {busy === "cancel" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />} Cancel order
          </Button>
        )}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** Reference, notes and dates of an order, when there are any. */
function OrderDetails({ order }: { order: SupplierOrder }) {
  const items = [
    order.reference && `Invoice ${order.reference}`,
    order.status === "Received" && order.receivedDate && `Received ${formatDay(order.receivedDate)}`,
    order.status === "Ordered" && order.expectedDate && `Expected ${formatDay(order.expectedDate)}`,
  ].filter(Boolean) as string[];
  if (items.length === 0 && !order.notes) return null;
  return (
    <div className="space-y-0.5 text-xs text-muted-foreground">
      {items.length > 0 && <p>{items.join(" · ")}</p>}
      {order.notes && <p className="italic">“{order.notes}”</p>}
    </div>
  );
}

const EMPTY_ORDERS: SupplierOrder[] = [];
const EMPTY_PAYMENTS: SupplierPayment[] = [];

export default function SuppliersPage() {
  const [tab, setTab] = useState<Tab>("directory");
  const { data, error, refetch, isPending } = useSuppliersData();
  // A search result points to one supplier or one order.
  const [target, setTarget] = useState<{ open?: string; order?: string }>({});
  const fromLink = useCallback((get: (key: string) => string | null) => {
    const order = get("order") ?? undefined;
    setTab(order ? "orders" : "directory");
    setTarget({ open: get("open") ?? undefined, order });
  }, []);

  return (
    <div className="space-y-6">
      <FromLink onLink={fromLink} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Suppliers</h1>
          <p className="text-sm text-muted-foreground">Directory, purchase orders, and payments.</p>
        </div>
        <Tabs
          tabs={[
            { value: "directory", label: "Directory" },
            { value: "orders", label: "Purchase orders" },
          ]}
          value={tab}
          onChange={(v) => {
            setTab(v as Tab);
            setTarget({});
          }}
        />
      </div>

      {!data ? (
        <QueryState error={isPending ? null : error} onRetry={() => refetch()} />
      ) : tab === "directory" ? (
        <Directory data={data} target={target.open} />
      ) : (
        <Orders data={data} target={target.order} />
      )}
    </div>
  );
}

function Directory({ data, target }: { data: SuppliersData; target?: string }) {
  const { suppliers, orders } = data;
  const canManage = useCanManage();
  const refresh = useRefreshAccounts();

  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [orderFor, setOrderFor] = useState<string | null>(null);
  useEffect(() => {
    if (target) setSelectedId(target);
  }, [target]);

  const { items: filtered, close } = useSearch(suppliers, query, supplierText);

  const payables = suppliers.reduce((s, x) => s + x.outstanding, 0);
  const openPos = Object.values(orders).flat().filter((p) => p.total - (p.paid ?? 0) > 0).length;
  const avgOnTime = suppliers.length ? Math.round(suppliers.reduce((s, x) => s + x.onTimePct, 0) / suppliers.length) : 0;

  function openAdd() { setEditing(null); setFormOpen(true); }
  function openEdit(s: Supplier) { setEditing(s); setFormOpen(true); }
  async function del(s: Supplier) {
    if (!confirm(`Delete supplier "${s.name}"?`)) return;
    try {
      await send("DELETE", `/api/suppliers/${s.id}`);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      await refresh();
    }
  }

  function exportCsv() {
    downloadCSV(
      "suppliers",
      ["Name", "Contact", "Phone", "Email", "Categories", "Outstanding", "Last order", "Rating", "On-time %"],
      filtered.map((s) => [s.name, s.contactName, s.phone, s.email, s.categories.join(" / "), s.outstanding, s.lastOrder, s.rating, s.onTimePct])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={exportCsv}><Download className="size-4" /> Export</Button>
        {canManage && <Button size="sm" onClick={openAdd}><Plus className="size-4" /> Add supplier</Button>}
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi icon={Truck} label="Suppliers" value={formatNumber(suppliers.length)} />
        <Kpi icon={Wallet} label="Payables" value={formatCurrency(payables)} tone={payables > 0 ? "destructive" : undefined} />
        <Kpi icon={ClipboardList} label="Open orders" value={formatNumber(openPos)} tone="brand" />
        <Kpi icon={Star} label="Avg. on-time" value={`${avgOnTime}%`} />
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-border p-4">
          <SearchInput value={query} onChange={setQuery} placeholder="Search supplier, contact, phone, or category…" className="max-w-sm" />
          <CloseNote show={close} query={query} className="mt-3" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 font-medium">Supplier</th>
                <th className="px-5 py-3 font-medium">Categories</th>
                <th className="px-5 py-3 font-medium">Rating</th>
                <th className="px-5 py-3 text-right font-medium">Outstanding</th>
                <th className="px-5 py-3 font-medium">Last order</th>
                {canManage && <th className="px-5 py-3 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id} onClick={() => setSelectedId(s.id)} className="cursor-pointer border-b border-border/60 last:border-0 hover:bg-muted/40">
                  <td className="px-5 py-3">
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-muted-foreground">{s.contactName || "—"}</p>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap gap-1">
                      {s.categories.length ? s.categories.map((c) => <Badge key={c} variant="muted">{c}</Badge>) : <span className="text-muted-foreground">—</span>}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    {s.rating > 0 ? (
                      <span className="inline-flex items-center gap-1 tabular-nums"><Star className="size-3.5 fill-warning text-warning" /> {s.rating.toFixed(1)}</span>
                    ) : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className={cn("px-5 py-3 text-right tabular-nums", s.outstanding > 0 ? "font-medium text-destructive" : "text-muted-foreground")}>
                    {s.outstanding > 0 ? formatCurrency(s.outstanding) : "—"}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-muted-foreground">{s.lastOrder === "—" ? "—" : formatDay(s.lastOrder)}</td>
                  {canManage && <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={(e) => { e.stopPropagation(); openEdit(s); }} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Edit ${s.name}`}>
                        <Pencil className="size-4" />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); del(s); }} className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Delete ${s.name}`}>
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </td>}
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={canManage ? 6 : 5} className="px-5 py-12 text-center text-muted-foreground">{suppliers.length === 0 ? "No suppliers yet." : <NoMatches query={query} what="suppliers" onClear={() => setQuery("")} />}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <SupplierFormDrawer open={formOpen} onClose={() => setFormOpen(false)} supplier={editing} />
      <SupplierDrawer
        data={data}
        supplierId={selectedId}
        onClose={() => setSelectedId(null)}
        onNewOrder={(id) => {
          setSelectedId(null);
          setOrderFor(id);
        }}
      />
      <PurchaseOrderDrawer
        suppliers={suppliers}
        open={!!orderFor}
        supplierId={orderFor}
        onClose={() => setOrderFor(null)}
        onPlaced={() => setSelectedId(orderFor)}
      />
    </div>
  );
}

function Orders({ data, target }: { data: SuppliersData; target?: string }) {
  const { suppliers, orders: ordersMap } = data;
  const canManage = useCanManage();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const all = useMemo<OrderRow[]>(() => {
    return suppliers
      .flatMap((sup) => (ordersMap[sup.id] ?? []).map((o) => ({ ...o, supplierId: sup.id, supplierName: sup.name })))
      .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number, undefined, { numeric: true }));
  }, [suppliers, ordersMap]);

  const [query, setQuery] = useState("");
  const { items: rows, close } = useSearch(all, query, orderText);
  const searchAll = useUIStore((s) => s.openSearch);
  const targetNumber = all.find((o) => o.id === target)?.number;
  useEffect(() => {
    if (!target || !targetNumber) return;
    setExpanded(target);
    setQuery(targetNumber);
  }, [target, targetNumber]);

  const totals = useMemo(() => {
    const unpaid = all.filter((p) => p.total - (p.paid ?? 0) > 0);
    return {
      count: all.length,
      awaiting: all.filter((p) => p.status === "Ordered").length,
      unpaidValue: unpaid.reduce((s, p) => s + (p.total - (p.paid ?? 0)), 0),
      value: all.reduce((s, p) => s + p.total, 0),
    };
  }, [all]);

  function exportCsv() {
    downloadCSV(
      "purchase-orders",
      ["PO", "Supplier", "Order date", "Delivery", "Expected", "Received", "Invoice no.", "Items", "Total", "Paid", "Balance", "Notes"],
      rows.map((p) => [
        p.number, p.supplierName, p.date, p.status, p.expectedDate ?? "", p.receivedDate ?? "", p.reference ?? "",
        p.lines.length, p.total, p.paid ?? 0, p.total - (p.paid ?? 0), p.notes ?? "",
      ])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={exportCsv}><Download className="size-4" /> Export</Button>
        {canManage && (
          <Button size="sm" onClick={() => setCreating(true)}><Plus className="size-4" /> New purchase order</Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi icon={ClipboardList} label="Total POs" value={formatNumber(totals.count)} />
        <Kpi icon={Truck} label="Awaiting delivery" value={formatNumber(totals.awaiting)} tone="brand" />
        <Kpi icon={Wallet} label="Unpaid" value={formatCurrency(totals.unpaidValue)} tone="destructive" />
        <Kpi icon={Wallet} label="Total ordered" value={formatCurrency(totals.value)} />
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-border p-4">
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput value={query} onChange={setQuery} placeholder="Search PO, supplier, product, invoice…" className="min-w-[200px] max-w-sm flex-1" />
            {query.trim() && <span className="ml-auto text-xs text-muted-foreground">{formatNumber(rows.length)} of {formatNumber(all.length)} orders</span>}
          </div>
          <CloseNote show={close} query={query} className="mt-3" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 font-medium">PO</th>
                <th className="px-5 py-3 font-medium">Supplier</th>
                <th className="px-5 py-3 font-medium">Date</th>
                <th className="px-5 py-3 text-right font-medium">Items</th>
                <th className="px-5 py-3 text-right font-medium">Total</th>
                <th className="px-5 py-3 font-medium">Delivery</th>
                <th className="px-5 py-3 font-medium">Payment</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const isOpen = expanded === p.id;
                const d = deliveryState(p);
                return (
                  <Fragment key={p.id}>
                    <tr onClick={() => setExpanded(isOpen ? null : p.id)} className="cursor-pointer border-b border-border/60 hover:bg-muted/40">
                      <td className="whitespace-nowrap px-5 py-3 font-medium">
                        <span className="inline-flex items-center gap-1">
                          <ChevronRight className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
                          {p.number}
                        </span>
                        {p.waiting && <Badge variant="warning" className="ml-2">Waiting to send</Badge>}
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">{p.supplierName}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-muted-foreground">{formatDay(p.date)}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">{p.lines.length}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-medium tabular-nums">{formatCurrency(p.total)}</td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <Badge variant={d.variant}>{d.label}</Badge>
                        {d.note && <span className="ml-2 text-xs text-muted-foreground">{d.note}</span>}
                      </td>
                      <td className="px-5 py-3"><Badge variant={payState(p).variant}>{payState(p).label}</Badge></td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-border/60 bg-muted/20">
                        <td colSpan={7} className="space-y-3 px-5 py-3">
                          <OrderDetails order={p} />
                          <LineItems order={p} />
                          <OrderActions supplierName={p.supplierName} order={p} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-muted-foreground">
                    {all.length === 0 ? "No purchase orders yet." : (
                      <NoMatches query={query} what="purchase orders" onClear={() => setQuery("")} onSearchAll={() => searchAll(query.trim())} />
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <PurchaseOrderDrawer suppliers={suppliers} open={creating} onClose={() => setCreating(false)} onPlaced={(id) => {
        setQuery("");
        setExpanded(id);
      }} />
    </div>
  );
}

function LineItems({ order }: { order: SupplierOrder }) {
  const remaining = order.total - (order.paid ?? 0);
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2 font-medium">Product</th>
            <th className="px-3 py-2 text-right font-medium">Qty</th>
            <th className="px-3 py-2 text-right font-medium">Unit cost</th>
            <th className="px-3 py-2 text-right font-medium">Line total</th>
          </tr>
        </thead>
        <tbody>
          {order.lines.map((l, i) => (
            <tr key={i} className="border-b border-border/60 last:border-0">
              <td className="px-3 py-2 font-medium">{l.name}</td>
              <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{l.quantity}</td>
              <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{formatCurrency(l.unitCost)}</td>
              <td className="px-3 py-2 text-right font-medium tabular-nums">{formatCurrency(l.quantity * l.unitCost)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="[&>tr>td]:px-3 [&>tr>td]:py-1.5">
          <tr className="border-t border-border">
            <td className="text-xs uppercase tracking-wide text-muted-foreground" colSpan={3}>Order total</td>
            <td className="text-right font-semibold tabular-nums">{formatCurrency(order.total)}</td>
          </tr>
          {(order.paid ?? 0) > 0 && (
            <tr>
              <td className="text-xs uppercase tracking-wide text-muted-foreground" colSpan={3}>Paid</td>
              <td className="text-right tabular-nums text-success">−{formatCurrency((order.paid ?? 0))}</td>
            </tr>
          )}
          {remaining > 0 && (
            <tr>
              <td className="text-xs uppercase tracking-wide text-muted-foreground" colSpan={3}>Remaining</td>
              <td className="text-right font-semibold tabular-nums text-destructive">{formatCurrency(remaining)}</td>
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );
}

function Kpi({ icon: Icon, label, value, tone }: { icon: typeof Truck; label: string; value: string; tone?: "brand" | "destructive" }) {
  return (
    <Card className="p-5">
      <div className={cn("flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground", tone === "brand" && "bg-brand/10 text-brand", tone === "destructive" && "bg-destructive/10 text-destructive")}>
        <Icon className="size-[18px]" />
      </div>
      <p className={cn("mt-3 text-2xl font-semibold tracking-tight tabular-nums", tone === "destructive" && "text-destructive")}>{value}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">{label}</p>
    </Card>
  );
}

/* ---------------- Add / edit supplier ---------------- */

const inputCls = "h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30";

const BLANK_SUPPLIER = { name: "", contactName: "", phone: "", email: "", address: "", categories: "", rating: "", onTimePct: "" };

function SupplierFormDrawer({ open, onClose, supplier }: { open: boolean; onClose: () => void; supplier?: Supplier | null }) {
  const refresh = useRefreshAccounts();
  const notifyAdd = useNotificationsStore((s) => s.add);
  const isEdit = !!supplier;

  const [form, setForm] = useState(BLANK_SUPPLIER);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    if (supplier) {
      setForm({
        name: supplier.name, contactName: supplier.contactName, phone: supplier.phone, email: supplier.email,
        address: supplier.address, categories: supplier.categories.join(", "),
        rating: String(supplier.rating || ""), onTimePct: String(supplier.onTimePct || ""),
      });
    } else setForm(BLANK_SUPPLIER);
  }, [open, supplier]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit() {
    if (!form.name.trim()) return setError("Company name is required.");
    const categories = form.categories.split(",").map((c) => c.trim()).filter(Boolean);
    const base = {
      name: form.name.trim(), contactName: form.contactName.trim(), phone: form.phone.trim(),
      email: form.email.trim(), address: form.address.trim(), categories,
      rating: Number(form.rating || 0), onTimePct: Math.round(Number(form.onTimePct || 0)),
    };
    setSaving(true);
    setError("");
    try {
      if (isEdit && supplier) await send("PATCH", `/api/suppliers/${supplier.id}`, base);
      else {
        await send("POST", "/api/suppliers", base);
        notifyAdd({ kind: "supplier", title: "Supplier added", body: base.name, href: "/suppliers" });
      }
      await refresh();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit supplier" : "Add supplier"}
      subtitle={isEdit ? supplier?.name : "Create a new supplier"}
      footer={
        <div className="space-y-2">
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button className="flex-1" onClick={submit} disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}{isEdit ? "Save changes" : "Save supplier"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <Labeled label="Company name" required><input className={inputCls} value={form.name} onChange={set("name")} /></Labeled>
        <div className="grid grid-cols-2 gap-3">
          <Labeled label="Contact person"><input className={inputCls} value={form.contactName} onChange={set("contactName")} /></Labeled>
          <Labeled label="Phone"><input className={inputCls} value={form.phone} onChange={set("phone")} /></Labeled>
        </div>
        <Labeled label="Email"><input type="email" className={inputCls} value={form.email} onChange={set("email")} /></Labeled>
        <Labeled label="Address"><input className={inputCls} value={form.address} onChange={set("address")} /></Labeled>
        <Labeled label="Categories (comma-separated)"><input className={inputCls} value={form.categories} onChange={set("categories")} placeholder="Brake System, Filters" /></Labeled>
        <div className="grid grid-cols-2 gap-3">
          <Labeled label="Rating (0–5)"><input type="number" min={0} max={5} step="0.1" className={inputCls} value={form.rating} onChange={set("rating")} /></Labeled>
          <Labeled label="On-time %"><input type="number" min={0} max={100} className={inputCls} value={form.onTimePct} onChange={set("onTimePct")} /></Labeled>
        </div>
      </div>
    </Drawer>
  );
}

function Labeled({ label, children, required }: { label: string; children: React.ReactNode; required?: boolean }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label} {required && <span className="text-destructive">*</span>}</span>
      {children}
    </label>
  );
}

/* ---------------- Supplier detail: payment + new order ---------------- */


function SupplierDrawer({
  data,
  supplierId,
  onClose,
  onNewOrder,
}: {
  data: SuppliersData;
  supplierId: string | null;
  onClose: () => void;
  onNewOrder: (supplierId: string) => void;
}) {
  const supplier = data.suppliers.find((x) => x.id === supplierId) ?? null;
  const orders = (supplierId && data.orders[supplierId]) || EMPTY_ORDERS;
  const payments = (supplierId && data.payments[supplierId]) || EMPTY_PAYMENTS;
  const products = useProductsStore((s) => s.products);
  const canManage = useCanManage();

  const linkedProducts = useMemo(
    () => (supplier ? products.filter((p) => supplier.categories.includes(p.category)) : []),
    [supplier, products]
  );

  if (!supplier) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>;

  const openCount = orders.filter((o) => o.total - (o.paid ?? 0) > 0).length;
  const awaiting = orders.filter((o) => o.status === "Ordered").length;

  return (
    <Drawer
      open={!!supplierId}
      onClose={onClose}
      title={supplier.name}
      subtitle={supplier.contactName ? `Contact: ${supplier.contactName}` : undefined}
      footer={
        canManage ? (
          <Button className="w-full" onClick={() => onNewOrder(supplier.id)}><Plus className="size-4" /> New purchase order</Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          {supplier.rating > 0 && <Badge variant="warning"><Star className="mr-1 size-3 fill-current" />{supplier.rating.toFixed(1)} · {supplier.onTimePct}% on time</Badge>}
          <Badge variant={supplier.outstanding > 0 ? "destructive" : "success"}>{supplier.outstanding > 0 ? `Owed ${formatCurrency(supplier.outstanding)}` : "Settled"}</Badge>
          {awaiting > 0 && <Badge variant="muted">{awaiting} awaiting delivery</Badge>}
        </div>

        <OfflineNote />

        {/* Amount owed summary */}
        <div className="rounded-lg border border-border p-4">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold">We owe</p>
            <p className={cn("text-xl font-bold tabular-nums", supplier.outstanding > 0 ? "text-destructive" : "text-success")}>{formatCurrency(supplier.outstanding)}</p>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {openCount > 0 ? `Across ${openCount} unpaid order${openCount > 1 ? "s" : ""} — record payments per order below.` : "All orders settled."}
          </p>
        </div>

        <div className="space-y-2 rounded-lg border border-border p-4 text-sm">
          <p className="flex items-center gap-2 text-muted-foreground"><Phone className="size-4" /> {supplier.phone || "—"}</p>
          <p className="flex items-center gap-2 text-muted-foreground"><Mail className="size-4" /> {supplier.email || "—"}</p>
          <p className="flex items-center gap-2 text-muted-foreground"><MapPin className="size-4" /> {supplier.address || "—"}</p>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold">Orders ({orders.length})</h3>
          {orders.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">No purchase orders yet.</p>
          ) : (
            <div className="space-y-3">
              {orders.map((o) => (
                <OrderCard key={o.id} order={o} supplierId={supplier.id} supplierName={supplier.name} />
              ))}
            </div>
          )}
        </div>

        {payments.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-semibold">Payments made</h3>
            <div className="overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className="border-b border-border/60 last:border-0">
                      <td className="px-3 py-2 text-muted-foreground">{formatDay(toInputValue(new Date(p.date)))}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{[p.orderNumber, p.method, p.waiting && "waiting to send"].filter(Boolean).join(" · ")}</td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums text-success">−{formatCurrency(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div>
          <h3 className="mb-2 text-sm font-semibold">Products supplied ({linkedProducts.length})</h3>
          {linkedProducts.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">No products linked yet.</p>
          ) : (
            <div className="overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <tbody>
                  {linkedProducts.slice(0, 8).map((p) => (
                    <tr key={p.id} className="border-b border-border/60 last:border-0">
                      <td className="px-3 py-2"><p className="font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{p.sku} · {p.category}</p></td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{p.quantity} in stock</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {linkedProducts.length > 8 && <p className="px-3 py-2 text-xs text-muted-foreground">+{linkedProducts.length - 8} more</p>}
            </div>
          )}
        </div>
      </div>
    </Drawer>
  );
}

function OrderCard({ order, supplierId, supplierName }: { order: SupplierOrder; supplierId: string; supplierName: string }) {
  const connected = useConnected();
  const refresh = useRefreshAccounts();
  const notify = useNotificationsStore((s) => s.add);
  const remaining = order.total - (order.paid ?? 0);
  const st = payState(order);
  const d = deliveryState(order);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState(PAY_METHODS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // One id per payment attempt, kept until it's saved, so a retry never pays twice.
  const pendingId = useRef<string | null>(null);

  async function pay(value: number) {
    if (!(value > 0) || busy) return;
    const id = (pendingId.current ??= newId());
    setBusy(true);
    setError("");
    try {
      let paid = Math.min(value, remaining);
      const later = () =>
        keepForLater("payment", { type: "SUPPLIER", supplierId, purchaseOrderId: order.id, partyName: supplierName, method, amount: paid }, id);
      if (!connected || order.waiting) later();
      else {
        try {
          paid = (await send<{ applied: number }>("POST", `/api/purchase-orders/${order.id}/payments`, { id, amount: value, method }, 10_000)).applied;
        } catch (e) {
          // No answer. Sent again with the same id, it is stored once either way.
          if (!(e instanceof ServerUnreachable)) throw e;
          later();
        }
      }
      pendingId.current = null;
      setAmount("");
      notify({ kind: "payment", title: "Payment made", body: `Paid ${formatCurrency(paid)} to ${supplierName} · ${order.number}`, href: "/suppliers" });
    } catch (e) {
      pendingId.current = null;
      setError((e as Error).message);
    } finally {
      void refresh();
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-border">
      <div className="flex items-start justify-between gap-2 border-b border-border px-3 py-2">
        <div>
          <p className="text-sm font-medium">{order.number}</p>
          {order.waiting && <Badge variant="warning" className="my-1">Waiting to send</Badge>}
          <p className="text-xs text-muted-foreground">{formatDay(order.date)} · {order.lines.length} product{order.lines.length === 1 ? "" : "s"}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <Badge variant={d.variant}>{d.label}</Badge>
          <Badge variant={st.variant}>{st.label}</Badge>
          <span className="text-sm font-semibold tabular-nums">{formatCurrency(order.total)}</span>
        </div>
      </div>

      {(order.reference || order.notes || order.expectedDate || order.receivedDate) && (
        <div className="border-b border-border/60 px-3 py-2"><OrderDetails order={order} /></div>
      )}

      <table className="w-full text-sm">
        <tbody>
          {order.lines.map((l, i) => (
            <tr key={i} className="border-b border-border/50 last:border-0">
              <td className="px-3 py-1.5">{l.name}</td>
              <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{l.quantity} × {formatCurrency(l.unitCost)}</td>
              <td className="px-3 py-1.5 text-right font-medium tabular-nums">{formatCurrency(l.quantity * l.unitCost)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {order.status === "Ordered" && (
        <div className="border-t border-border px-3 py-2">
          <OrderActions supplierName={supplierName} order={order} />
        </div>
      )}

      <div className="border-t border-border px-3 py-2">
        {remaining <= 0 ? (
          <p className="text-xs font-medium text-success">Paid in full</p>
        ) : (
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Paid {formatCurrency(order.paid ?? 0)}</span>
              <span className="font-medium text-destructive">Remaining {formatCurrency(remaining)}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-[7rem] flex-1">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₵</span>
                <input type="number" min={0} step="0.01" max={remaining} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount paid" className="h-8 w-full rounded-md border border-input bg-background pl-6 pr-2 text-sm outline-none focus:border-brand" />
              </div>
              <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method" className="h-8 rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-brand">
                {PAY_METHODS.map((m) => <option key={m}>{m}</option>)}
              </select>
              <Button size="sm" variant="outline" onClick={() => pay(Number(amount || 0))} disabled={busy || !(Number(amount) > 0)}>
                {busy && <Loader2 className="size-4 animate-spin" />} Record
              </Button>
              <Button size="sm" onClick={() => pay(remaining)} disabled={busy}>Pay full</Button>
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
