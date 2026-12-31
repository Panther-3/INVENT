"use client";

import { useCallback, useEffect, Fragment, useMemo, useState } from "react";
import {
  AlertTriangle, Undo2, Plus, X, Trash2, Package, PackageCheck, Download, ChevronRight,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Drawer } from "@/components/ui/drawer";
import { useProductsStore } from "@/store/products-store";
import { useNotificationsStore } from "@/store/notifications-store";
import { enqueue, flushQueue, queueChanged } from "@/lib/offline/sync";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { FromLink } from "@/components/shared/from-link";
import { ProductPicker } from "@/components/shared/product-picker";
import { QueryState } from "@/components/shared/query-state";
import { NoMatches, SearchInput } from "@/components/shared/search-input";
import { useSearch } from "@/hooks/use-search";
import { returnText } from "@/lib/searchable";
import { useUIStore } from "@/store/ui-store";
import { useReceipt, useReturns } from "@/hooks/use-returns";
import { DEFAULT_FILTER, resolveRange, toInputValue } from "@/lib/date-range";
import {
  RETURN_REASONS,
  REFUND_METHODS,
  returnNumber,
  type RefundMethod,
  type ReturnReason,
  type ReturnRecord,
} from "@/lib/returns";
import { formatCurrency, formatNumber, formatPastTime, downloadCSV, cn } from "@/lib/utils";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-brand";
// Faulty / expired goods usually get written off; preference goods go back on the shelf.
const defaultRestock = (reason: ReturnReason) => reason === "Disliked" || reason === "Wrong item";

export default function ReturnsPage() {
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const range = useMemo(() => resolveRange(filter), [filter]);
  const { returns: loaded, error, refetch, isPlaceholderData } = useReturns(range);
  const inPeriod = useMemo(() => loaded ?? [], [loaded]);
  const [query, setQuery] = useState("");
  const { items: returns } = useSearch(inPeriod, query, returnText, { near: false });
  const searchAll = useUIStore((s) => s.openSearch);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  // A search result points to one return on its day.
  const fromLink = useCallback((get: (key: string) => string | null) => {
    const day = get("day");
    if (day) setFilter({ preset: "custom", from: day, to: day });
    setQuery(get("q") ?? "");
    setExpanded(get("open"));
  }, []);

  const totals = useMemo(() => {
    const refund = returns.reduce((s, r) => s + r.refundTotal, 0);
    const items = returns.reduce((s, r) => s + r.lines.reduce((a, l) => a + l.quantity, 0), 0);
    const restocked = returns.reduce((s, r) => s + r.lines.filter((l) => l.restock).reduce((a, l) => a + l.quantity, 0), 0);
    return { refund, items, restocked, count: returns.length };
  }, [returns]);

  function exportCsv() {
    downloadCSV(
      `returns-${toInputValue(range.start)}-to-${toInputValue(range.end)}`,
      ["Date", "Return", "Receipt", "Customer", "Recorded by", "Item", "Qty", "Unit price", "Refund", "Reason", "Restocked", "Method"],
      returns.flatMap((r) => {
        const d = new Date(r.at);
        return r.lines.map((l) => [
          d.toLocaleString("en-GB"), returnNumber(r.id), r.reference ?? "", r.customer ?? "", r.recordedBy, l.name, l.quantity, l.unitPrice,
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
          <p className="text-sm text-muted-foreground">Every return in the shop, whichever till it was made on.</p>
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

      <FromLink onLink={fromLink} />
      <DateRangeFilter value={filter} onChange={setFilter} />
      <p className="text-sm text-muted-foreground">
        Showing <span className="font-medium text-foreground">{range.label}</span>
        {query.trim() && loaded && ` · ${formatNumber(returns.length)} of ${formatNumber(inPeriod.length)} returns match “${query.trim()}”. The figures below are for these.`}
      </p>

      {!loaded ? (
        <QueryState error={error} onRetry={() => void refetch()} />
      ) : (
      <div className={cn("space-y-6 transition-opacity", isPlaceholderData && "opacity-50")}>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Total refunds" value={formatCurrency(totals.refund)} tone="destructive" />
        <Kpi label="Returns" value={formatNumber(totals.count)} />
        <Kpi label="Items returned" value={fmtQty(totals.items)} />
        <Kpi label="Items restocked" value={fmtQty(totals.restocked)} tone="success" />
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-border p-4">
          <SearchInput value={query} onChange={setQuery} placeholder="Search receipt, customer, product, reason…" className="max-w-sm" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 font-medium">Date &amp; time</th>
                <th className="px-5 py-3 font-medium">Return</th>
                <th className="px-5 py-3 font-medium">Receipt</th>
                <th className="px-5 py-3 font-medium">Recorded by</th>
                <th className="px-5 py-3 text-right font-medium">Items</th>
                <th className="px-5 py-3 font-medium">Method</th>
                <th className="px-5 py-3 text-right font-medium">Refund</th>
              </tr>
            </thead>
            <tbody>
              {returns.map((r) => {
                const isOpen = expanded === r.id;
                return (
                  <Fragment key={r.id}>
                    <tr onClick={() => setExpanded(isOpen ? null : r.id)} className="cursor-pointer border-b border-border/60 hover:bg-muted/40">
                      <td className="px-5 py-3 font-medium">
                        <span className="inline-flex items-center gap-1">
                          <ChevronRight className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
                          {formatPastTime(r.at)}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">
                        {returnNumber(r.id)}
                        {r.waiting && <Badge variant="warning" className="ml-2">Waiting to send</Badge>}
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">{r.reference || "—"}</td>
                      <td className="px-5 py-3 text-muted-foreground">{r.recordedBy || "—"}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">{fmtQty(r.lines.reduce((a, l) => a + l.quantity, 0))}</td>
                      <td className="px-5 py-3"><Badge variant="muted">{r.method}</Badge></td>
                      <td className="px-5 py-3 text-right font-medium tabular-nums text-destructive">−{formatCurrency(r.refundTotal)}</td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-border/60 bg-muted/20">
                        <td colSpan={7} className="px-5 py-3">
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
                          {r.customer && <p className="mt-2 text-xs text-muted-foreground">Customer: {r.customer}</p>}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {returns.length === 0 && (
                <tr><td colSpan={7} className="px-5 py-12 text-center text-muted-foreground">
                  {inPeriod.length === 0 && !query.trim() ? "No returns in this period." : (
                    <NoMatches query={query} what="returns in this period" onClear={() => setQuery("")} onSearchAll={() => searchAll(query.trim())} />
                  )}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      </div>
      )}

      <NewReturnDrawer open={open} onClose={() => setOpen(false)} listed={inPeriod} />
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

interface DraftLine {
  productId: string;
  name: string;
  quantity: number; // whole items: stock is counted in whole items
  unitPrice: number;
  reason: ReturnReason;
  restock: boolean;
}

function NewReturnDrawer({ open, onClose, listed }: { open: boolean; onClose: () => void; listed: ReturnRecord[] }) {
  const products = useProductsStore((s) => s.products);
  const notify = useNotificationsStore((s) => s.add);

  const [reference, setReference] = useState("");
  const [customer, setCustomer] = useState("");
  const [method, setMethod] = useState<RefundMethod>("Cash");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [receipt, setReceipt] = useState(""); // the receipt number once it has been typed in full
  const { earlier, buyer } = useReceipt(open ? receipt : "", listed);
  const owes = (buyer?.owes ?? 0) > 0;
  const buyerId = buyer?.id;
  const buyerName = buyer?.name;
  // Goods bought on credit weren't paid for, so the refund comes off the debt unless changed.
  useEffect(() => {
    if (!buyerId) return;
    setCustomer(buyerName ?? "");
    if (owes) setMethod("Store credit");
  }, [buyerId, buyerName, owes]);

  const refundTotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);

  function reset() {
    setReference(""); setCustomer(""); setMethod("Cash"); setLines([]); setReceipt(""); setProblem(null);
  }
  function addProduct(id: string) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    setLines((prev) => {
      if (prev.some((l) => l.productId === id)) return prev;
      return [...prev, { productId: p.id, name: p.name, quantity: 1, unitPrice: p.sellingPrice || 0, reason: "Faulty", restock: defaultRestock("Faulty") }];
    });
   
  }
  function patch(id: string, p: Partial<DraftLine>) {
    setLines((prev) => prev.map((l) => (l.productId === id ? { ...l, ...p } : l)));
  }

  function submit() {
    const returned = lines.filter((l) => l.quantity > 0);
    if (returned.length === 0) return;
    // Resellable items go back into stock when this is applied.
    try {
      enqueue("return", {
        reference: reference.trim() || undefined,
        customerName: customer.trim() || undefined,
        customerId: method === "Store credit" ? buyer?.id : undefined, // for this device's own figures
        method,
        items: returned.map((l) => {
          const product = products.find((p) => p.id === l.productId);
          return {
            productId: product?.id,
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
    } catch {
      setProblem("This return couldn't be saved: the browser's storage is full or blocked. Don't refund the customer yet. Free some space and try again.");
      return;
    }
    queueChanged();
    void flushQueue();
    notify({
      kind: "return",
      title: "Return processed",
      body: `${formatCurrency(refundTotal)} refunded · ${returned.length} item(s) · ${method}`,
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
          {problem && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{problem}</p>}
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
            <Input value={reference} onChange={(e) => setReference(e.target.value)} onBlur={() => setReceipt(reference)} placeholder="R-123456" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Customer (optional)</span>
            <Input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Name" />
          </label>
        </div>

        {earlier.length > 0 && (
          <div role="alert" className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
            <div>
              <p className="font-medium">This receipt already has a refund</p>
              {earlier.map((r) => (
                <p key={r.id} className="mt-0.5 text-xs text-muted-foreground">
                  {formatCurrency(r.refundTotal)} by {r.recordedBy || "another user"}, {formatPastTime(r.at)}:{" "}
                  {r.lines.map((l) => `${formatNumber(l.quantity)} ${l.name}`).join(", ")}
                </p>
              ))}
            </div>
          </div>
        )}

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
          {buyer && owes && (
            <span className={cn("block text-xs", method === "Store credit" ? "text-muted-foreground" : "text-warning")}>
              {method === "Store credit"
                ? `Comes off the ${formatCurrency(buyer.owes)} ${buyer.name} owes. No money is handed over.`
                : `${buyer.name} still owes ${formatCurrency(buyer.owes)}. Choose Store credit to take this off it instead of paying money out.`}
            </span>
          )}
          {!buyer && method === "Store credit" && (
            <span className="block text-xs text-warning">
              Only a receipt sold to a named customer changes what they owe. This refund won&apos;t be on anyone&apos;s account.
            </span>
          )}
        </label>

        {/* Product picker */}
        <ProductPicker
          placeholder="Search a product to return…"
          onPick={(p) => addProduct(p.id)}
          detail={(p) => [p.sku, p.brand].filter(Boolean).join(" · ")}
          right={(p) => formatCurrency(p.sellingPrice)}
        />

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
                      <input type="number" min={0} step={1} value={l.quantity} onChange={(e) => patch(l.productId, { quantity: Math.max(0, Math.floor(Number(e.target.value))) })} className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm" />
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