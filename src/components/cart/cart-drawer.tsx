"use client";

import { useState } from "react";
import { COMPANY_NAME } from "@/lib/brand";
import { Minus, Plus, Trash2, ShoppingCart } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { ReceiptModal, type Receipt } from "@/components/cart/receipt-modal";
import { CustomerPicker } from "@/components/cart/customer-picker";
import { useCustomers } from "@/hooks/use-accounts";
import { useConnected } from "@/hooks/use-connected";
import { useCartStore } from "@/store/cart-store";
import { useNotificationsStore } from "@/store/notifications-store";
import { useProductsStore } from "@/store/products-store";
import { useUIStore } from "@/store/ui-store";
import { useAuthStore } from "@/store/auth-store";
import { isSalesperson } from "@/lib/roles";
import { enqueue, flushQueue, queueChanged } from "@/lib/offline/sync";
import { formatCurrency, formatPastTime, cn } from "@/lib/utils";

const TAX_RATE = 0.03;
const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const PAYMENT_METHODS = ["Cash", "Mobile Money", "Card"] as const;

// Date, time and a random tail, e.g. R-261222-071055-K3F. The database needs
// receipt numbers to be unique, including across two tills in the same second.
function receiptNumber() {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  const date = `${two(d.getFullYear() % 100)}${two(d.getMonth() + 1)}${two(d.getDate())}`;
  const time = `${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  const tail = Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, "0");
  return `R-${date}-${time}-${tail}`;
}

export function CartDrawer() {
  const user = useAuthStore((s) => s.user);
  const open = useUIStore((s) => s.cartOpen);
  const setCartOpen = useUIStore((s) => s.setCartOpen);
  const { lines, customer, setCustomer, setQuantity, setUnitPrice, removeLine, clear } = useCartStore();
  const accounts = useCustomers();
  const connected = useConnected();
  const notify = useNotificationsStore((s) => s.add);
  const products = useProductsStore((s) => s.products);

  const [method, setMethod] = useState<(typeof PAYMENT_METHODS)[number]>("Cash");
  const [received, setReceived] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Never rendered for roles that can't sell, such as accountants.
  if (!isSalesperson(user?.role)) return null;

  // In whole pesewas, exactly as the server adds them up.
  const subtotal = cents(lines.reduce((s, l) => s + cents(l.unitPrice * l.quantity), 0));
  const tax = cents(subtotal * TAX_RATE);
  const total = cents(subtotal + tax);
  const unpriced = lines.some((l) => l.unitPrice <= 0);

  const receivedNum = cents(Math.max(0, Number(received) || 0));
  // Change is only handed back on cash; other methods are verified for the exact amount.
  const change = method === "Cash" ? Math.max(0, cents(receivedNum - total)) : 0;
  const shortfall = receivedNum < total;
  // What isn't paid now goes on the chosen customer's account. An amount must be
  // entered (0 counts), so nobody is put in debt by a box left empty.
  const owing = customer && shortfall && received !== "" ? cents(total - receivedNum) : 0;
  const canCharge = lines.length > 0 && !unpriced && (!shortfall || owing > 0);
  const account = customer ? accounts.data?.find((c) => c.id === customer.id) : undefined;
  const owedBefore = account?.balance ?? account?.creditBalance ?? 0;
  const owedAfter = cents(owedBefore + owing);

  // Carts filled before products had database ids refer to them by SKU.
  const productOf = (id: string) => products.find((p) => p.id === id) ?? products.find((p) => p.sku === id);

  function checkout() {
    const number = receiptNumber();
    // Saved on this device first, then sent to the database (and retried if it can't be reached).
    try {
      enqueue("sale", {
        reference: number,
        method,
        tax,
        paid: Math.min(receivedNum, total),
        ...(change > 0 ? { received: receivedNum } : {}),
        ...(customer ? { customer: { id: customer.id, name: customer.name, phone: customer.phone || undefined, isNew: customer.isNew } } : {}),
        items: lines.map((l) => {
          const product = productOf(l.productId);
          return {
            productId: product?.id,
            sku: product?.sku ?? l.productId,
            name: l.name,
            unitPrice: l.unitPrice,
            unitCost: product?.costPrice ?? 0,
            quantity: l.quantity,
          };
        }),
      });
    } catch {
      // Never hand over a receipt for a sale that isn't stored anywhere.
      setProblem("This sale couldn't be saved: the browser's storage is full or blocked. Nothing was charged. Free some space and try again.");
      return;
    }
    setProblem(null);
    queueChanged();
    void flushQueue();
    const seen = accounts.dataUpdatedAt;
    setReceipt({
      title: "Sales Receipt",
      number,
      dateTime: new Date().toLocaleString("en-GB"),
      business: user?.businessName ?? COMPANY_NAME,
      cashier: user?.name ?? "Cashier",
      method: receivedNum > 0 ? method : "On credit",
      customer: customer ? { name: customer.name, phone: customer.phone } : undefined,
      sale: {
        lines: lines.map((l) => ({ name: l.name, brand: l.brand, quantity: l.quantity, unitPrice: l.unitPrice })),
        subtotal,
        tax,
        total,
        received: receivedNum,
        change,
        onCredit: owing,
      },
      balance:
        customer && (owing > 0 || owedBefore !== 0)
          ? {
              previous: owedBefore,
              outstanding: owedAfter,
              // Another till may have changed it since.
              asOf: !connected && !customer.isNew && seen ? `Earlier balance as known on this till at ${formatPastTime(seen)}.` : undefined,
            }
          : undefined,
    });
    clear();
    setReceived("");
    setCartOpen(false);
    // notify() alerts every user of the business.
    if (customer && owing > 0) {
      notify({
        kind: "sale",
        title: "Sale on credit",
        body: `${customer.name} took ${formatCurrency(total)} of goods and owes ${formatCurrency(owing)} of it.`,
        href: `/customers?open=${customer.id}`,
      });
    } else {
      const saleBody = `${formatCurrency(total)} · ${lines.length} item(s) · ${method}`;
      notify({ kind: "sale", title: "Sale completed", body: saleBody, href: "/pos" });
    }
  }

  return (
    <>
      <Drawer
        open={open}
        onClose={() => setCartOpen(false)}
        title="Cart"
        subtitle={`${lines.length} item(s)`}
        footer={
          lines.length > 0 && (
            <div className="space-y-3">
              {problem && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{problem}</p>}
              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Tax (3%)</span>
                  <span className="tabular-nums">{formatCurrency(tax)}</span>
                </div>
                <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                  <span>Total</span>
                  <span className="tabular-nums">{formatCurrency(total)}</span>
                </div>
              </div>

              <CustomerPicker value={customer} onChange={setCustomer} />

              <div className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-xs text-muted-foreground">Payment</span>
                <div className="flex flex-1 gap-1">
                  {PAYMENT_METHODS.map((m) => (
                    <button
                      key={m}
                      onClick={() => setMethod(m)}
                      className={cn(
                        "flex-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                        method === m
                          ? "border-brand bg-brand/10 text-brand"
                          : "border-input text-muted-foreground hover:bg-muted"
                      )}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Amount received & change */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-16 shrink-0 text-xs text-muted-foreground">Received</span>
                  <div className="relative flex-1">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₵</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={received}
                      onChange={(e) => setReceived(e.target.value)}
                      placeholder="0.00"
                      className={cn(
                        "h-9 w-full rounded-md border bg-background pl-6 pr-2 text-right text-sm outline-none focus:border-brand",
                        shortfall && received !== "" ? "border-warning" : "border-input"
                      )}
                    />
                  </div>
                  <button
                    onClick={() => setReceived(total.toFixed(2))}
                    className="shrink-0 rounded-md border border-input px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted"
                  >
                    Exact
                  </button>
                  {customer && (
                    <button
                      onClick={() => setReceived("0")}
                      className="shrink-0 rounded-md border border-input px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted"
                    >
                      All on credit
                    </button>
                  )}
                </div>
                {owing > 0 ? null : method === "Cash" ? (
                  <div className="flex justify-between px-1 text-sm">
                    <span className="text-muted-foreground">Change</span>
                    <span className={cn("font-semibold tabular-nums", change > 0 ? "text-success" : "text-muted-foreground")}>
                      {formatCurrency(change)}
                    </span>
                  </div>
                ) : (
                  <p className="px-1 text-xs text-muted-foreground">
                    Confirm the exact {method} amount was received — no change is given.
                  </p>
                )}
                {customer && owing > 0 && (
                  <div className="rounded-md bg-warning/10 px-3 py-2 text-xs">
                    <p className="flex justify-between gap-2 font-medium">
                      <span>Goes on {customer.name}&apos;s account</span>
                      <span className="tabular-nums">{formatCurrency(owing)}</span>
                    </p>
                    <p className="flex justify-between gap-2 text-muted-foreground">
                      <span>They will owe</span>
                      <span className="tabular-nums">{formatCurrency(Math.max(0, owedAfter))}</span>
                    </p>
                  </div>
                )}
                {!customer && shortfall && received !== "" && (
                  <p className="px-1 text-xs text-warning">
                    Received is less than the total due. Choose a customer to sell the rest on credit.
                  </p>
                )}
              </div>

              {unpriced && (
                <p className="rounded-md bg-warning/10 px-3 py-2 text-xs text-warning">
                  Some items have no price yet — set a unit price before charging.
                </p>
              )}
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => { clear(); setReceived(""); }}>
                  Clear
                </Button>
                <Button className="flex-1" disabled={!canCharge} onClick={checkout}>
                  {owing > 0 ? `Sell, ${formatCurrency(owing)} on credit` : `Charge ${formatCurrency(total)}`}
                </Button>
              </div>
            </div>
          )
        }
      >
        {lines.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <ShoppingCart className="size-6" />
            </div>
            <p className="text-sm text-muted-foreground">
              Your cart is empty. Add products from the POS or any product list.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {lines.map((l) => (
              <li key={l.productId} className="rounded-lg border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{l.name}</p>
                    {l.brand && <p className="text-xs text-muted-foreground">{l.brand}</p>}
                  </div>
                  <button
                    onClick={() => removeLine(l.productId)}
                    className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label="Remove item"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button onClick={() => setQuantity(l.productId, l.quantity - 1)} className="rounded-md border border-input p-1 hover:bg-muted">
                      <Minus className="size-3.5" />
                    </button>
                    <span className="w-8 text-center text-sm tabular-nums">{l.quantity}</span>
                    <button onClick={() => setQuantity(l.productId, l.quantity + 1)} className="rounded-md border border-input p-1 hover:bg-muted">
                      <Plus className="size-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">₵</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={l.unitPrice || ""}
                      placeholder="0.00"
                      onChange={(e) => setUnitPrice(l.productId, Number(e.target.value))}
                      className={cn(
                        "h-8 w-20 rounded-md border bg-background px-2 text-right text-sm outline-none focus:border-brand",
                        l.unitPrice <= 0 ? "border-warning" : "border-input"
                      )}
                    />
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="text-xs text-warning">
                    {(() => {
                      const p = productOf(l.productId);
                      if (!p || p.quantity >= l.quantity) return null;
                      return p.quantity > 0 ? `Only ${p.quantity} in stock` : "None in stock";
                    })()}
                  </span>
                  <span className="text-sm font-medium tabular-nums">{formatCurrency(l.unitPrice * l.quantity)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Drawer>

      {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}