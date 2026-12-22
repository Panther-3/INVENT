"use client";

import { Fragment, useMemo, useState } from "react";
import {
  Undo2, Plus, X, Search, Trash2, Package, PackageCheck, Download, ChevronRight,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Drawer } from "@/components/ui/drawer";
import { useProductsStore } from "@/store/products-store";
import { useNotificationsStore } from "@/store/notifications-store";
import { record as saveRecord } from "@/lib/outbox";
import { useAuthStore } from "@/store/auth-store";
import {
  useReturnsStore,
  RETURN_REASONS,
  REFUND_METHODS,
  type ReturnLine,
  type ReturnReason,
  type RefundMethod,
} from "@/store/returns-store";
import { formatCurrency, formatNumber, downloadCSV, cn } from "@/lib/utils";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-brand";
// Faulty / expired goods usually get written off; preference goods go back on the shelf.
const defaultRestock = (reason: ReturnReason) => reason === "Disliked" || reason === "Wrong item";

export default function ReturnsPage() {
  const returns = useReturnsStore((s) => s.returns);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const totals = useMemo(() => {
    const refund = returns.reduce((s, r) => s + r.refundTotal, 0);
    const items = returns.reduce((s, r) => s + r.lines.reduce((a, l) => a + l.quantity, 0), 0);
    const restocked = returns.reduce((s, r) => s + r.lines.filter((l) => l.restock).reduce((a, l) => a + l.quantity, 0), 0);
    return { refund, items, restocked, count: returns.length };
  }, [returns]);

  function exportCsv() {
    downloadCSV(
      "returns",
      ["Date", "Return", "Reference", "Item", "Qty", "Unit price", "Refund", "Reason", "Restocked", "Method"],
      returns.flatMap((r) => {
        const d = new Date(r.dateTime);
        return r.lines.map((l) => [
          d.toLocaleString(), r.id, r.reference ?? "", l.name, l.quantity, l.unitPrice,
          l.unitPrice * l.quantity, l.reason, l.restock ? "Yes" : "No", r.method,
        ]);
      })
    );
  }

  const fmtQty = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Returns &amp; refunds</h1>
          <p className="text-sm text-muted-foreground">Record returned goods, refund the customer, and restock items that can be resold.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={returns.length === 0}>
            <Download className="size-4" /> Export
          </Button>
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="size-4" /> New return
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Total refunds" value={formatCurrency(totals.refund)} tone="destructive" />
        <Kpi label="Returns" value={formatNumber(totals.count)} />
        <Kpi label="Items returned" value={fmtQty(totals.items)} />
        <Kpi label="Items restocked" value={fmtQty(totals.restocked)} tone="success" />
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 font-medium">Date &amp; time</th>
                <th className="px-5 py-3 font-medium">Return</th>
                <th className="px-5 py-3 font-medium">Reference</th>
                <th className="px-5 py-3 text-right font-medium">Items</th>
                <th className="px-5 py-3 font-medium">Method</th>
                <th className="px-5 py-3 text-right font-medium">Refund</th>
              </tr>
            </thead>
            <tbody>
              {returns.map((r) => {
                const isOpen = expanded === r.id;
                const dt = new Date(r.dateTime);
                return (
                  <Fragment key={r.id}>
                    <tr onClick={() => setExpanded(isOpen ? null : r.id)} className="cursor-pointer border-b border-border/60 hover:bg-muted/40">
                      <td className="px-5 py-3 font-medium">
                        <span className="inline-flex items-center gap-1">
                          <ChevronRight className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
                          {dt.toLocaleDateString()} · {dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-muted-foreground">{r.id}</td>
                      <td className="px-5 py-3 text-muted-foreground">{r.reference || "—"}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">{r.lines.length}</td>
                      <td className="px-5 py-3"><Badge variant="muted">{r.method}</Badge></td>
                      <td className="px-5 py-3 text-right font-medium tabular-nums text-destructive">−{formatCurrency(r.refundTotal)}</td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-border/60 bg-muted/20">
                        <td colSpan={6} className="px-5 py-3">
                          <div className="overflow-hidden rounded-lg border border-border bg-card">
                            <table className="w-full text-sm">
                              <tbody>
                                {r.lines.map((l, i) => (
                                  <tr key={i} className="border-b border-border/50 last:border-0">
                                    <td className="px-3 py-1.5">{l.name}</td>
                                    <td className="px-3 py-1.5"><Badge variant="muted">{l.reason}</Badge></td>
                                    <td className="px-3 py-1.5">
                                      {l.restock
                                        ? <span className="inline-flex items-center gap-1 text-xs text-success"><PackageCheck className="size-3.5" /> Restocked</span>
                                        : <span className="text-xs text-muted-foreground">Written off</span>}
                                    </td>
                                    <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{fmtQty(l.quantity)} × {formatCurrency(l.unitPrice)}</td>
                                    <td className="px-3 py-1.5 text-right font-medium tabular-nums">{formatCurrency(l.quantity * l.unitPrice)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          {r.customer && <p className="mt-2 text-xs text-muted-foreground">Customer: {r.customer} · handled by {r.cashier}</p>}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {returns.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No returns recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <NewReturnDrawer open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "success" | "destructive" }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn("mt-2 text-2xl font-semibold tracking-tight tabular-nums", tone === "success" && "text-success", tone === "destructive" && "text-destructive")}>{value}</p>
    </Card>
  );
}

type DraftLine = ReturnLine;

function NewReturnDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const products = useProductsStore((s) => s.products);
  const adjustStock = useProductsStore((s) => s.adjustStock);
  const recordReturn = useReturnsStore((s) => s.recordReturn);
  const notify = useNotificationsStore((s) => s.add);
  const cashier = useAuthStore((s) => s.user?.name ?? "Cashier");

  const [reference, setReference] = useState("");
  const [customer, setCustomer] = useState("");
  const [method, setMethod] = useState<RefundMethod>("Cash");
  const [pick, setPick] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);

  const matches = pick.trim()
    ? products.filter((p) => p.name.toLowerCase().includes(pick.toLowerCase()) || p.sku.toLowerCase().includes(pick.toLowerCase())).slice(0, 6)
    : [];
  const refundTotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);

  function reset() {
    setReference(""); setCustomer(""); setMethod("Cash"); setPick(""); setLines([]);
  }
  function addProduct(id: string) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    setLines((prev) => {
      if (prev.some((l) => l.productId === id)) return prev;
      return [...prev, { productId: p.id, name: p.name, quantity: 1, unitPrice: p.sellingPrice || 0, reason: "Faulty", restock: defaultRestock("Faulty") }];
    });
    setPick("");
  }
  function patch(id: string, p: Partial<DraftLine>) {
    setLines((prev) => prev.map((l) => (l.productId === id ? { ...l, ...p } : l)));
  }

  function submit() {
    const returned = lines.filter((l) => l.quantity > 0);
    if (returned.length === 0) return;
    const record = recordReturn({
      reference: reference.trim() || undefined,
      customer: customer.trim() || undefined,
      method,
      cashier,
      lines: returned.map((l) => ({ ...l })),
    });
    saveRecord("/api/returns", {
      reference: reference.trim() || undefined,
      customerName: customer.trim() || undefined,
      method,
      items: returned.map((l) => {
        const product = products.find((p) => p.id === l.productId);
        return {
          sku: product?.sku ?? l.productId,
          name: l.name,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          unitCost: product?.costPrice ?? 0,
          reason: l.reason,
          restock: l.restock,
        };
      }),
    });
    // Put resellable items back into stock.
    returned.forEach((l) => { if (l.restock) adjustStock(l.productId, l.quantity); });
    notify({
      kind: "return",
      title: "Return processed",
      body: `${formatCurrency(record.refundTotal)} refunded · ${returned.length} item(s) · ${method}`,
      href: "/returns",
    });
    reset();
    onClose();
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="New return"
      subtitle="Refund returned goods"
      footer={
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Refund total</span>
            <span className="font-semibold tabular-nums text-destructive">{formatCurrency(refundTotal)}</span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => { reset(); onClose(); }}>Cancel</Button>
            <Button className="flex-1" disabled={lines.length === 0 || refundTotal <= 0} onClick={submit}>
              Refund {formatCurrency(refundTotal)}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Original receipt (optional)</span>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="R-123456" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Customer (optional)</span>
            <Input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Name" />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Refund method</span>
          <div className="flex gap-1">
            {REFUND_METHODS.map((m) => (
              <button
                key={m}
                onClick={() => setMethod(m)}
                className={cn(
                  "flex-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                  method === m ? "border-brand bg-brand/10 text-brand" : "border-input text-muted-foreground hover:bg-muted"
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </label>

        {/* Product picker */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Search a product to return…" className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none focus:border-brand" />
          {matches.length > 0 && (
            <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-border bg-card shadow-lg">
              {matches.map((p) => (
                <button key={p.id} onClick={() => addProduct(p.id)} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted">
                  <span><span className="font-medium">{p.name}</span> <span className="text-xs text-muted-foreground">{p.sku}</span></span>
                  <span className="text-xs text-muted-foreground">{formatCurrency(p.sellingPrice)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {lines.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
            <Package className="size-6" /> Search and add the returned products.
          </div>
        ) : (
          <div className="space-y-2">
            {lines.map((l) => {
              const unit = products.find((p) => p.id === l.productId)?.unitOfMeasure ?? "";
              return (
                <div key={l.productId} className="rounded-lg border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">{l.name}</p>
                    <button onClick={() => setLines((prev) => prev.filter((x) => x.productId !== l.productId))} className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="size-4" /></button>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[11px] text-muted-foreground">Qty {unit && `(${unit})`}</span>
                      <input type="number" min={0} step="0.01" value={l.quantity} onChange={(e) => patch(l.productId, { quantity: Math.max(0, Number(e.target.value)) })} className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm" />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[11px] text-muted-foreground">Refund / unit (₵)</span>
                      <input type="number" min={0} step="0.01" value={l.unitPrice} onChange={(e) => patch(l.productId, { unitPrice: Math.max(0, Number(e.target.value)) })} className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm" />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[11px] text-muted-foreground">Reason</span>
                      <select value={l.reason} onChange={(e) => { const reason = e.target.value as ReturnReason; patch(l.productId, { reason, restock: defaultRestock(reason) }); }} className={cn(selectClass, "h-8")}>
                        {RETURN_REASONS.map((rr) => <option key={rr} value={rr}>{rr}</option>)}
                      </select>
                    </label>
                    <label className="flex items-end gap-2 pb-1">
                      <input type="checkbox" checked={l.restock} onChange={(e) => patch(l.productId, { restock: e.target.checked })} className="size-4" />
                      <span className="text-xs text-muted-foreground">Put back in stock</span>
                    </label>
                  </div>
                  <div className="mt-1.5 text-right text-sm font-medium tabular-nums">{formatCurrency(l.unitPrice * l.quantity)}</div>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Restocked items go back into inventory automatically. Faulty or expired goods are written off (not restocked).
        </p>
      </div>
    </Drawer>
  );
}