"use client";

import { useEffect, useMemo, useState, Fragment } from "react";
import {
  Search, Plus, Download, Truck, Wallet, ClipboardList, Star,
  Phone, Mail, MapPin, Pencil, Trash2, ChevronRight, ArrowLeft, Package,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { Drawer } from "@/components/ui/drawer";
import { type Supplier } from "@/lib/mock-data";
import {
  useSuppliersStore,
  type OrderLine,
  type SupplierOrder,
  type SupplierPayment,
} from "@/store/suppliers-store";
import { useProductsStore } from "@/store/products-store";
import { useNotificationsStore } from "@/store/notifications-store";
import { formatCurrency, formatNumber, cn, downloadCSV } from "@/lib/utils";

type Tab = "directory" | "orders";

// An order's payment state (payments are tied to orders now).
function payState(o: SupplierOrder): { label: string; variant: "muted" | "warning" | "success" } {
  const remaining = o.total - (o.paid ?? 0);
  if (remaining <= 0) return { label: "Paid", variant: "success" };
  if ((o.paid ?? 0) > 0) return { label: "Partly paid", variant: "warning" };
  return { label: "Unpaid", variant: "muted" };
}

// Stable references so store selectors don't loop.
const EMPTY_ORDERS: SupplierOrder[] = [];
const EMPTY_PAYMENTS: SupplierPayment[] = [];

export default function SuppliersPage() {
  const [tab, setTab] = useState<Tab>("directory");

  return (
    <div className="space-y-6">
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
          onChange={(v) => setTab(v as Tab)}
        />
      </div>

      {tab === "directory" ? <Directory /> : <Orders onGoToDirectory={() => setTab("directory")} />}
    </div>
  );
}

function Directory() {
  const suppliers = useSuppliersStore((s) => s.suppliers);
  const orders = useSuppliersStore((s) => s.orders);
  const removeSupplier = useSuppliersStore((s) => s.removeSupplier);

  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return suppliers.filter(
      (s) => !q || s.name.toLowerCase().includes(q) || s.contactName.toLowerCase().includes(q) || s.categories.join(" ").toLowerCase().includes(q)
    );
  }, [suppliers, query]);

  const payables = suppliers.reduce((s, x) => s + x.outstanding, 0);
  const openPos = Object.values(orders).flat().filter((p) => p.total - (p.paid ?? 0) > 0).length;
  const avgOnTime = suppliers.length ? Math.round(suppliers.reduce((s, x) => s + x.onTimePct, 0) / suppliers.length) : 0;

  function openAdd() { setEditing(null); setFormOpen(true); }
  function openEdit(s: Supplier) { setEditing(s); setFormOpen(true); }
  function del(s: Supplier) {
    if (confirm(`Delete supplier "${s.name}"? Their orders and payment history will be removed too.`)) removeSupplier(s.id);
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
        <Button size="sm" onClick={openAdd}><Plus className="size-4" /> Add supplier</Button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi icon={Truck} label="Suppliers" value={formatNumber(suppliers.length)} />
        <Kpi icon={Wallet} label="Payables" value={formatCurrency(payables)} tone={payables > 0 ? "destructive" : undefined} />
        <Kpi icon={ClipboardList} label="Open orders" value={formatNumber(openPos)} tone="brand" />
        <Kpi icon={Star} label="Avg. on-time" value={`${avgOnTime}%`} />
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-border p-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search supplier, contact, or category…"
              className="h-9 w-full rounded-lg border border-input bg-muted/40 pl-9 pr-3 text-sm outline-none focus:border-brand focus:bg-background"
            />
          </div>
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
                <th className="px-5 py-3 text-right font-medium">Actions</th>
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
                  <td className="px-5 py-3 text-muted-foreground">{s.lastOrder}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={(e) => { e.stopPropagation(); openEdit(s); }} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Edit ${s.name}`}>
                        <Pencil className="size-4" />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); del(s); }} className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Delete ${s.name}`}>
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No suppliers match your search.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <SupplierFormDrawer open={formOpen} onClose={() => setFormOpen(false)} supplier={editing} />
      <SupplierDrawer supplierId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  );
}

function Orders({ onGoToDirectory }: { onGoToDirectory: () => void }) {
  const suppliers = useSuppliersStore((s) => s.suppliers);
  const ordersMap = useSuppliersStore((s) => s.orders);
  const [expanded, setExpanded] = useState<string | null>(null);

  const all = useMemo(() => {
    return suppliers
      .flatMap((sup) => (ordersMap[sup.id] ?? []).map((o) => ({ ...o, supplierId: sup.id, supplierName: sup.name })))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [suppliers, ordersMap]);

  const totals = useMemo(() => {
    const open = all.filter((p) => p.total - (p.paid ?? 0) > 0);
    return {
      count: all.length,
      open: open.length,
      openValue: open.reduce((s, p) => s + (p.total - (p.paid ?? 0)), 0),
      value: all.reduce((s, p) => s + p.total, 0),
    };
  }, [all]);

  function exportCsv() {
    downloadCSV(
      "purchase-orders",
      ["PO", "Supplier", "Date", "Items", "Total", "Status"],
      all.map((p) => [p.id, p.supplierName, p.date, p.lines.length, p.total, p.status])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={exportCsv}><Download className="size-4" /> Export</Button>
        <Button size="sm" onClick={onGoToDirectory}><Plus className="size-4" /> New purchase order</Button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi icon={ClipboardList} label="Total POs" value={formatNumber(totals.count)} />
        <Kpi icon={ClipboardList} label="Open POs" value={formatNumber(totals.open)} tone="brand" />
        <Kpi icon={Wallet} label="Open value" value={formatCurrency(totals.openValue)} tone="destructive" />
        <Kpi icon={Wallet} label="Total ordered" value={formatCurrency(totals.value)} />
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 font-medium">PO</th>
                <th className="px-5 py-3 font-medium">Supplier</th>
                <th className="px-5 py-3 font-medium">Date</th>
                <th className="px-5 py-3 text-right font-medium">Items</th>
                <th className="px-5 py-3 text-right font-medium">Total</th>
                <th className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {all.map((p) => {
                const isOpen = expanded === p.id;
                return (
                  <Fragment key={p.id}>
                    <tr onClick={() => setExpanded(isOpen ? null : p.id)} className="cursor-pointer border-b border-border/60 hover:bg-muted/40">
                      <td className="px-5 py-3 font-medium">
                        <span className="inline-flex items-center gap-1">
                          <ChevronRight className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
                          {p.id}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">{p.supplierName}</td>
                      <td className="px-5 py-3 text-muted-foreground">{p.date}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">{p.lines.length}</td>
                      <td className="px-5 py-3 text-right font-medium tabular-nums">{formatCurrency(p.total)}</td>
                      <td className="px-5 py-3"><Badge variant={payState(p).variant}>{payState(p).label}</Badge></td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-border/60 bg-muted/20">
                        <td colSpan={6} className="px-5 py-3">
                          <LineItems order={p} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {all.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No purchase orders yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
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
  const addSupplier = useSuppliersStore((s) => s.addSupplier);
  const updateSupplier = useSuppliersStore((s) => s.updateSupplier);
  const notifyAdd = useNotificationsStore((s) => s.add);
  const isEdit = !!supplier;

  const [form, setForm] = useState(BLANK_SUPPLIER);
  const [error, setError] = useState("");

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

  function submit() {
    if (!form.name.trim()) return setError("Company name is required.");
    const categories = form.categories.split(",").map((c) => c.trim()).filter(Boolean);
    const base = {
      name: form.name.trim(), contactName: form.contactName.trim(), phone: form.phone.trim(),
      email: form.email.trim(), address: form.address.trim(), categories,
      rating: Number(form.rating || 0), onTimePct: Number(form.onTimePct || 0),
    };
    if (isEdit && supplier) updateSupplier(supplier.id, base);
    else {
      addSupplier(base);
      notifyAdd({ kind: "supplier", title: "Supplier added", body: base.name, href: "/suppliers" });
    }
    onClose();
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
            <Button className="flex-1" onClick={submit}>{isEdit ? "Save changes" : "Save supplier"}</Button>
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


function SupplierDrawer({ supplierId, onClose }: { supplierId: string | null; onClose: () => void }) {
  const supplier = useSuppliersStore((s) => s.suppliers.find((x) => x.id === supplierId) ?? null);
  const orders = useSuppliersStore((s) => (supplierId ? s.orders[supplierId] ?? EMPTY_ORDERS : EMPTY_ORDERS));
  const payments = useSuppliersStore((s) => (supplierId ? s.payments[supplierId] ?? EMPTY_PAYMENTS : EMPTY_PAYMENTS));
  const recordPayment = useSuppliersStore((s) => s.recordPayment);
  const createOrder = useSuppliersStore((s) => s.createOrder);
  const notify = useNotificationsStore((s) => s.add);
  const products = useProductsStore((s) => s.products);

  const linkedProducts = useMemo(
    () => (supplier ? products.filter((p) => supplier.categories.includes(p.category)) : []),
    [supplier, products]
  );

  const [mode, setMode] = useState<"view" | "order">("view");
  const [pick, setPick] = useState("");
  const [lines, setLines] = useState<OrderLine[]>([]);

  useEffect(() => {
    setMode("view");
    setPick("");
    setLines([]);
  }, [supplierId]);

  if (!supplier) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>;

  const openCount = orders.filter((o) => o.total - (o.paid ?? 0) > 0).length;

  const matches = pick.trim()
    ? products.filter((p) => p.name.toLowerCase().includes(pick.toLowerCase()) || p.sku.toLowerCase().includes(pick.toLowerCase())).slice(0, 6)
    : [];

  function addLine(productId: string) {
    const p = products.find((x) => x.id === productId);
    if (!p) return;
    setLines((prev) => {
      const found = prev.find((l) => l.productId === productId);
      if (found) return prev.map((l) => (l.productId === productId ? { ...l, quantity: l.quantity + 1 } : l));
      return [...prev, { productId: p.id, name: p.name, quantity: 1, unitCost: p.costPrice || 0 }];
    });
    setPick("");
  }
  const orderTotal = lines.reduce((s, l) => s + l.quantity * l.unitCost, 0);

  function placeOrder() {
    if (lines.length === 0) return;
    const total = orderTotal;
    createOrder(supplier!.id, lines);
    setLines([]);
    setMode("view");
    notify({
      kind: "order",
      title: "Purchase order placed",
      body: `${supplier!.name} · ${formatCurrency(total)}`,
      href: "/suppliers",
    });
  }

  return (
    <Drawer
      open={!!supplierId}
      onClose={onClose}
      title={supplier.name}
      subtitle={mode === "order" ? "New purchase order" : supplier.contactName ? `Contact: ${supplier.contactName}` : undefined}
      footer={
        mode === "view" ? (
          <Button className="w-full" onClick={() => setMode("order")}><Plus className="size-4" /> New order</Button>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Order total</span>
              <span className="font-semibold tabular-nums">{formatCurrency(orderTotal)}</span>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => { setMode("view"); setLines([]); }}>Cancel</Button>
              <Button className="flex-1" onClick={placeOrder} disabled={lines.length === 0}>Place order</Button>
            </div>
          </div>
        )
      }
    >
      {mode === "order" ? (
        /* -------- order builder -------- */
        <div className="space-y-4">
          <button onClick={() => { setMode("view"); setLines([]); }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Back to supplier
          </button>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Search a product to add…" className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none focus:border-brand" />
            {matches.length > 0 && (
              <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-border bg-card shadow-lg">
                {matches.map((p) => (
                  <button key={p.id} onClick={() => addLine(p.id)} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted">
                    <span><span className="font-medium">{p.name}</span> <span className="text-xs text-muted-foreground">{p.sku}</span></span>
                    <span className="text-xs text-muted-foreground">{formatCurrency(p.costPrice)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {lines.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
              <Package className="size-6" /> Search and add products to build this order.
            </div>
          ) : (
            <div className="space-y-2">
              {lines.map((l) => (
                <div key={l.productId} className="rounded-lg border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">{l.name}</p>
                    <button onClick={() => setLines((prev) => prev.filter((x) => x.productId !== l.productId))} className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="size-4" /></button>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <label className="text-xs text-muted-foreground">Qty</label>
                    <input type="number" min={1} value={l.quantity} onChange={(e) => setLines((prev) => prev.map((x) => x.productId === l.productId ? { ...x, quantity: Math.max(1, Number(e.target.value)) } : x))} className="h-8 w-16 rounded-md border border-input bg-background px-2 text-sm" />
                    <label className="ml-2 text-xs text-muted-foreground">Unit ₵</label>
                    <input type="number" min={0} step="0.01" value={l.unitCost} onChange={(e) => setLines((prev) => prev.map((x) => x.productId === l.productId ? { ...x, unitCost: Math.max(0, Number(e.target.value)) } : x))} className="h-8 w-24 rounded-md border border-input bg-background px-2 text-sm" />
                    <span className="ml-auto text-sm font-medium tabular-nums">{formatCurrency(l.quantity * l.unitCost)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">Placing the order adds its total to what you owe {supplier.name} and brings the quantities into stock.</p>
        </div>
      ) : (
        /* -------- view -------- */
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            {supplier.rating > 0 && <Badge variant="warning"><Star className="mr-1 size-3 fill-current" />{supplier.rating.toFixed(1)} · {supplier.onTimePct}% on time</Badge>}
            <Badge variant={supplier.outstanding > 0 ? "destructive" : "success"}>{supplier.outstanding > 0 ? `Owed ${formatCurrency(supplier.outstanding)}` : "Settled"}</Badge>
          </div>

          {/* Amount owed summary */}
          <div className="rounded-lg border border-border p-4">
            <div className="flex items-baseline justify-between">
              <p className="text-sm font-semibold">We owe</p>
              <p className={cn("text-xl font-bold tabular-nums", supplier.outstanding > 0 ? "text-destructive" : "text-success")}>{formatCurrency(supplier.outstanding)}</p>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {openCount > 0 ? `Across ${openCount} open order${openCount > 1 ? "s" : ""} — record payments per order below.` : "All orders settled."}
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
                  <OrderCard
                    key={o.id}
                    order={o}
                    onPay={(amount) => {
                      const applied = Math.min(amount, o.total - (o.paid ?? 0));
                      recordPayment(supplier.id, o.id, amount);
                      if (applied > 0) {
                        notify({
                          kind: "payment",
                          title: "Payment made",
                          body: `Paid ${formatCurrency(applied)} to ${supplier.name} · ${o.id}`,
                          href: "/suppliers",
                        });
                      }
                    }}
                  />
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
                        <td className="px-3 py-2 text-muted-foreground">{p.date}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{p.orderId}</td>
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
      )}
    </Drawer>
  );
}

function OrderCard({ order, onPay }: { order: SupplierOrder; onPay: (amount: number) => void }) {
  const remaining = order.total - (order.paid ?? 0);
  const st = payState(order);
  const [amount, setAmount] = useState("");

  function submit(v: number) {
    if (v > 0) { onPay(v); setAmount(""); }
  }

  return (
    <div className="rounded-lg border border-border">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <div>
          <p className="text-sm font-medium">{order.id}</p>
          <p className="text-xs text-muted-foreground">{order.date} · {order.lines.length} products</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={st.variant}>{st.label}</Badge>
          <span className="text-sm font-semibold tabular-nums">{formatCurrency(order.total)}</span>
        </div>
      </div>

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

      <div className="border-t border-border px-3 py-2">
        {remaining <= 0 ? (
          <p className="text-xs font-medium text-success">Paid in full</p>
        ) : (
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Paid {formatCurrency((order.paid ?? 0))}</span>
              <span className="font-medium text-destructive">Remaining {formatCurrency(remaining)}</span>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₵</span>
                <input type="number" min={0} step="0.01" max={remaining} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount paid" className="h-8 w-full rounded-md border border-input bg-background pl-6 pr-2 text-sm outline-none focus:border-brand" />
              </div>
              <Button size="sm" variant="outline" onClick={() => submit(Number(amount || 0))} disabled={Number(amount || 0) <= 0}>Record</Button>
              <Button size="sm" onClick={() => submit(remaining)}>Pay full</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}