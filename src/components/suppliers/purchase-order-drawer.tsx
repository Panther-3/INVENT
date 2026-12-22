"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2, Package, PackageCheck, Plus, Search, Trash2 } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { useProductsStore } from "@/store/products-store";
import { useNotificationsStore } from "@/store/notifications-store";
import { OfflineNote } from "@/components/suppliers/offline-note";
import { NEW_ORDER, useRefreshAccounts } from "@/hooks/use-accounts";
import { useConnected } from "@/hooks/use-connected";
import { newId } from "@/lib/outbox";
import { send, ServerUnreachable } from "@/lib/http";
import { keepForLater, refreshProducts } from "@/lib/offline/sync";
import { PAY_METHODS, type SupplierAccount } from "@/lib/accounts";
import { formatDay, toInputValue } from "@/lib/date-range";
import { formatCurrency, formatNumber, cn } from "@/lib/utils";
import type { Product } from "@/types";

interface DraftLine {
  productId: string;
  name: string;
  sku: string;
  // Kept as typed so a box can be cleared and retyped.
  quantity: string;
  unitCost: string;
}

const inputCls =
  "h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30";
const smallInput =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums outline-none focus:border-brand";

const today = () => toInputValue(new Date());
const num = (v: string) => (v.trim() === "" ? NaN : Number(v));
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const isLow = (p: Product) => !!p.stockKnown && p.quantity <= p.reorderLevel;
// Enough to bring stock back to twice the reorder level.
const suggestedQty = (p: Product) => Math.max(1, p.reorderLevel * 2 - p.quantity);

/** Build and place a purchase order: pick a supplier, add products, choose whether the goods are already in. */
export function PurchaseOrderDrawer({
  suppliers,
  open,
  onClose,
  supplierId: initialSupplierId,
  onPlaced,
}: {
  suppliers: SupplierAccount[];
  open: boolean;
  onClose: () => void;
  supplierId?: string | null;
  onPlaced?: (orderId: string) => void;
}) {
  const refresh = useRefreshAccounts();
  const connected = useConnected();
  const products = useProductsStore((s) => s.products);
  const notify = useNotificationsStore((s) => s.add);

  const [supplierId, setSupplierId] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [pick, setPick] = useState("");
  const [date, setDate] = useState(today);
  const [expectedDate, setExpectedDate] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [received, setReceived] = useState(true);
  const [paidNow, setPaidNow] = useState("");
  const [payMethod, setPayMethod] = useState(PAY_METHODS[0]);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  // One id per order being built, so pressing twice (or retrying) saves it once.
  const orderId = useRef("");

  useEffect(() => {
    if (!open) return;
    setSupplierId(initialSupplierId ?? "");
    setLines([]);
    setPick("");
    setDate(today());
    setExpectedDate("");
    setReference("");
    setNotes("");
    setReceived(true);
    setPaidNow("");
    setPayMethod(PAY_METHODS[0]);
    setTried(false);
    setServerError("");
    orderId.current = newId();
  }, [open, initialSupplierId]);

  const supplier = suppliers.find((x) => x.id === supplierId) ?? null;
  const supplierProducts = useMemo(
    () => (supplier ? products.filter((p) => supplier.categories.includes(p.category)) : []),
    [supplier, products]
  );
  const inOrder = new Set(lines.map((l) => l.productId));
  const lowStock = supplierProducts.filter((p) => isLow(p) && !inOrder.has(p.id));

  const matches = useMemo(() => {
    const q = pick.trim().toLowerCase();
    if (!q) return [];
    const theirs = new Set(supplierProducts.map((p) => p.id));
    return products
      .filter((p) => [p.name, p.sku, p.brand ?? ""].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => Number(theirs.has(b.id)) - Number(theirs.has(a.id)))
      .slice(0, 8);
  }, [pick, products, supplierProducts]);

  function addProduct(p: Product, quantity = 1) {
    setLines((prev) => {
      const found = prev.find((l) => l.productId === p.id);
      if (found) {
        const q = num(found.quantity);
        return prev.map((l) => (l.productId === p.id ? { ...l, quantity: String((Number.isFinite(q) ? q : 0) + quantity) } : l));
      }
      return [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          sku: p.sku,
          quantity: String(quantity),
          unitCost: p.costPrice > 0 ? String(p.costPrice) : "",
        },
      ];
    });
    setPick("");
  }
  const patch = (id: string, v: Partial<DraftLine>) =>
    setLines((prev) => prev.map((l) => (l.productId === id ? { ...l, ...v } : l)));

  // --- figures and checks ---
  const badQty = (l: DraftLine) => !(Number.isInteger(num(l.quantity)) && num(l.quantity) > 0);
  const badCost = (l: DraftLine) => !(num(l.unitCost) >= 0);
  const lineTotal = (l: DraftLine) => (badQty(l) || badCost(l) ? 0 : num(l.quantity) * num(l.unitCost));
  const total = round2(lines.reduce((s, l) => s + lineTotal(l), 0));
  const units = lines.reduce((s, l) => s + (badQty(l) ? 0 : num(l.quantity)), 0);
  const paid = paidNow.trim() === "" ? 0 : num(paidNow);

  const errors: string[] = [];
  if (!supplier) errors.push("Choose a supplier.");
  if (lines.length === 0) errors.push("Add at least one product.");
  if (lines.some(badQty)) errors.push("Enter a whole quantity above 0 for every item.");
  if (lines.some(badCost)) errors.push("Enter a unit cost for every item.");
  if (lines.length > 0 && !lines.some(badQty) && !lines.some(badCost) && total <= 0) errors.push("The order total must be above zero.");
  if (!date || date > today()) errors.push("The order date can't be in the future.");
  if (!received && expectedDate && expectedDate < date) errors.push("Expected delivery is before the order date.");
  if (!(paid >= 0)) errors.push("Paid now must be a number.");
  else if (paid > total) errors.push("Paid now is more than the order total.");

  async function place() {
    if (errors.length > 0 || !supplier) {
      setTried(true);
      return;
    }
    if (saving) return;
    const orderLines = lines.map((l) => ({
      productId: l.productId,
      name: l.name,
      quantity: num(l.quantity),
      unitCost: num(l.unitCost),
    }));
    const amount = round2(paid);
    setSaving(true);
    setServerError("");
    try {
      const body = {
        supplierId: supplier.id,
        date,
        expectedDate: received ? undefined : expectedDate || undefined,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        received,
        lines: orderLines,
        ...(amount > 0 ? { paidNow: { amount, method: payMethod } } : {}),
      };
      const id = orderId.current;
      let number = NEW_ORDER;
      if (!connected) keepForLater("order.create", body, id);
      else {
        try {
          number = (await send<{ number: string }>("POST", "/api/purchase-orders", { id, ...body }, 15_000)).number;
          // The server put received goods into stock with the order.
          await Promise.all([refresh(), received ? refreshProducts() : null]);
        } catch (e) {
          // No answer. Sent again with the same id, it is placed once either way.
          if (!(e instanceof ServerUnreachable)) throw e;
          keepForLater("order.create", body, id);
        }
      }

      const parts = [number, supplier.name, formatCurrency(total)];
      if (amount > 0) parts.push(`paid ${formatCurrency(amount)}`);
      if (!received && expectedDate) parts.push(`due ${formatDay(expectedDate)}`);
      notify({
        kind: "order",
        title: received ? "Stock received from supplier" : "Purchase order placed",
        body: parts.join(" · "),
        href: "/suppliers",
      });
      onPlaced?.(id);
      onClose();
    } catch (e) {
      setServerError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const show = tried && errors.length > 0;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="lg"
      title="New purchase order"
      subtitle={supplier ? supplier.name : "Choose a supplier and add the products you're buying"}
      footer={
        <div className="space-y-3">
          {serverError && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{serverError}</p>
          )}
          {show && (
            <ul className="space-y-0.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 text-sm">
            <span className="text-muted-foreground">
              {lines.length} product{lines.length === 1 ? "" : "s"} · {formatNumber(units)} unit{units === 1 ? "" : "s"}
            </span>
            <div className="text-right">
              <p>
                <span className="text-muted-foreground">Order total </span>
                <span className="text-lg font-semibold tabular-nums">{formatCurrency(total)}</span>
              </p>
              {paid > 0 && paid <= total && (
                <p className="text-xs text-muted-foreground">
                  Still owed after payment: <span className="font-medium text-foreground">{formatCurrency(total - paid)}</span>
                </p>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button className="flex-[2]" onClick={place} disabled={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : received ? <PackageCheck className="size-4" /> : <Plus className="size-4" />}
              {received ? "Place order & add to stock" : "Place order"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        <OfflineNote />
        {/* Supplier */}
        <section className="space-y-2">
          <Label>Supplier</Label>
          <select
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            className={cn(inputCls, tried && !supplier && "border-destructive")}
          >
            <option value="">Choose a supplier…</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {supplier && (
            <p className="text-xs text-muted-foreground">
              {supplier.categories.length ? `Supplies ${supplier.categories.join(", ")}. ` : ""}
              {supplier.outstanding > 0 ? `You currently owe ${formatCurrency(supplier.outstanding)}.` : "Nothing owed at the moment."}
            </p>
          )}
        </section>

        {/* Items */}
        <section className="space-y-3">
          <Label>Products</Label>

          {lowStock.length > 0 && (
            <div className="rounded-lg border border-warning/40 bg-warning/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <AlertTriangle className="size-4 text-warning" />
                  {lowStock.length} of {supplier?.name}&apos;s products {lowStock.length === 1 ? "is" : "are"} running low
                </p>
                <Button size="sm" variant="outline" onClick={() => lowStock.forEach((p) => addProduct(p, suggestedQty(p)))}>
                  Add all
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {lowStock.slice(0, 8).map((p) => (
                  <button
                    key={p.id}
                    onClick={() => addProduct(p, suggestedQty(p))}
                    className="rounded-full border border-border bg-card px-2.5 py-1 text-xs hover:border-brand hover:text-brand"
                    title={`Adds ${suggestedQty(p)} to bring stock back up`}
                  >
                    + {p.name} <span className="text-muted-foreground">({formatNumber(p.quantity)} left)</span>
                  </button>
                ))}
                {lowStock.length > 8 && (
                  <span className="px-1 py-1 text-xs text-muted-foreground">+{lowStock.length - 8} more</span>
                )}
              </div>
            </div>
          )}

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={pick}
              onChange={(e) => setPick(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches[0]) {
                  e.preventDefault();
                  addProduct(matches[0]);
                }
              }}
              placeholder="Search products by name, SKU or brand…"
              className={cn(inputCls, "pl-9")}
            />
            {matches.length > 0 && (
              <div className="absolute z-10 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-card shadow-lg">
                {matches.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => addProduct(p)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{p.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {p.sku} · {p.stockKnown ? `${formatNumber(p.quantity)} in stock` : "stock not counted"}
                        {inOrder.has(p.id) ? " · in this order" : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {p.costPrice > 0 ? formatCurrency(p.costPrice) : "no cost yet"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {lines.length === 0 ? (
            <div
              className={cn(
                "flex flex-col items-center gap-2 rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground",
                tried ? "border-destructive/50" : "border-border"
              )}
            >
              <Package className="size-6" />
              Search for products above to add them to this order.
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-border">
              <div className="hidden grid-cols-[1fr_5.5rem_7rem_7rem_2rem] gap-2 border-b border-border bg-muted/30 px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground sm:grid">
                <span>Product</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Unit cost</span>
                <span className="text-right">Total</span>
                <span />
              </div>
              {lines.map((l) => {
                const p = products.find((x) => x.id === l.productId);
                return (
                  <div
                    key={l.productId}
                    className="grid grid-cols-2 items-center gap-2 border-b border-border/60 px-3 py-2.5 last:border-0 sm:grid-cols-[1fr_5.5rem_7rem_7rem_2rem]"
                  >
                    <div className="col-span-2 min-w-0 sm:col-span-1">
                      <p className="truncate text-sm font-medium">{l.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {l.sku}
                        {p?.stockKnown ? ` · ${formatNumber(p.quantity)} in stock` : ""}
                      </p>
                    </div>
                    <label className="text-xs text-muted-foreground sm:contents">
                      <span className="sm:hidden">Qty</span>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        inputMode="decimal"
                        aria-label={`Quantity of ${l.name}`}
                        value={l.quantity}
                        onChange={(e) => patch(l.productId, { quantity: e.target.value })}
                        className={cn(smallInput, tried && badQty(l) && "border-destructive")}
                      />
                    </label>
                    <label className="text-xs text-muted-foreground sm:contents">
                      <span className="sm:hidden">Unit cost (₵)</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        inputMode="decimal"
                        aria-label={`Unit cost of ${l.name}`}
                        placeholder="0.00"
                        value={l.unitCost}
                        onChange={(e) => patch(l.productId, { unitCost: e.target.value })}
                        className={cn(smallInput, tried && badCost(l) && "border-destructive")}
                      />
                    </label>
                    <p className="text-sm font-medium tabular-nums sm:text-right">{formatCurrency(lineTotal(l))}</p>
                    <button
                      onClick={() => setLines((prev) => prev.filter((x) => x.productId !== l.productId))}
                      className="justify-self-end rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Remove ${l.name}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Details */}
        <section className="grid gap-3 sm:grid-cols-2">
          <Field label="Order date">
            <input
              type="date"
              value={date}
              max={today()}
              onChange={(e) => setDate(e.target.value)}
              className={cn(inputCls, tried && (!date || date > today()) && "border-destructive")}
            />
          </Field>
          <Field label="Supplier invoice / waybill no. (optional)">
            <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} className={inputCls} />
          </Field>
          <Field label="Notes (optional)" className="sm:col-span-2">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              maxLength={500}
              className={cn(inputCls, "h-auto py-2")}
            />
          </Field>
        </section>

        {/* Delivery */}
        <section className="space-y-3 rounded-lg border border-border p-4">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={received}
              onChange={(e) => setReceived(e.target.checked)}
              className="mt-0.5 size-4 accent-[hsl(var(--brand))]"
            />
            <span>
              <span className="block text-sm font-medium">The goods came with this order</span>
              <span className="block text-xs text-muted-foreground">
                {received
                  ? "Quantities are added to stock now, and each product's cost price becomes the unit cost above."
                  : "The order waits as “Ordered”. Stock and cost prices update when you mark it received."}
              </span>
            </span>
          </label>
          {!received && (
            <Field label="Expected delivery (optional)">
              <input
                type="date"
                value={expectedDate}
                min={date || undefined}
                onChange={(e) => setExpectedDate(e.target.value)}
                className={cn(inputCls, "sm:max-w-xs", tried && expectedDate && expectedDate < date && "border-destructive")}
              />
            </Field>
          )}
        </section>

        {/* Payment */}
        <section className="space-y-2 rounded-lg border border-border p-4">
          <Label>Paid now (optional)</Label>
          <p className="text-xs text-muted-foreground">
            Leave empty if you&apos;ll pay later. You can record payments against this order at any time.
          </p>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[9rem] flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₵</span>
              <input
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={paidNow}
                onChange={(e) => setPaidNow(e.target.value)}
                className={cn(inputCls, "pl-7", tried && (!(paid >= 0) || paid > total) && "border-destructive")}
              />
            </div>
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className={cn(inputCls, "w-auto")}>
              {PAY_METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <Button variant="outline" onClick={() => setPaidNow(total > 0 ? total.toFixed(2) : "")} disabled={total <= 0}>
              Full amount
            </Button>
          </div>
        </section>
      </div>
    </Drawer>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{children}</p>;
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1", className)}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
