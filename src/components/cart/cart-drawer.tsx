"use client";

import { useState } from "react";
import { Minus, Plus, Trash2, ShoppingCart } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { ReceiptModal, type Receipt } from "@/components/cart/receipt-modal";
import { useCartStore } from "@/store/cart-store";
import { useNotificationsStore } from "@/store/notifications-store";
import { useUIStore } from "@/store/ui-store";
import { useAuthStore } from "@/store/auth-store";
import { isSalesperson } from "@/lib/roles";
import { formatCurrency, cn } from "@/lib/utils";

const TAX_RATE = 0.03;
const PAYMENT_METHODS = ["Cash", "Mobile Money", "Card"] as const;

export function CartDrawer() {
  const user = useAuthStore((s) => s.user);
  const open = useUIStore((s) => s.cartOpen);
  const setCartOpen = useUIStore((s) => s.setCartOpen);
  const { lines, setQuantity, setUnitPrice, removeLine, clear } = useCartStore();
  const notify = useNotificationsStore((s) => s.add);

  const [method, setMethod] = useState<(typeof PAYMENT_METHODS)[number]>("Cash");
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  // The cart is a salesperson-only tool; never render it for other roles.
  if (!isSalesperson(user?.role)) return null;

  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const tax = subtotal * TAX_RATE;
  const total = subtotal + tax;
  const unpriced = lines.some((l) => l.unitPrice <= 0);

  function checkout() {
    setReceipt({
      number: `R-${Date.now().toString().slice(-6)}`,
      dateTime: new Date().toLocaleString(),
      business: user?.businessName ?? "BusinessFlow",
      cashier: user?.name ?? "Cashier",
      method,
      lines: lines.map((l) => ({ name: l.name, brand: l.brand, quantity: l.quantity, unitPrice: l.unitPrice })),
      subtotal,
      tax,
      total,
    });
    clear();
    setCartOpen(false);
    notify({
      kind: "sale",
      title: "Sale completed",
      body: `${formatCurrency(total)} · ${lines.length} item(s) · ${method}`,
      href: "/pos",
    });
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

              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Payment</span>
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

              {unpriced && (
                <p className="rounded-md bg-warning/10 px-3 py-2 text-xs text-warning">
                  Some items have no price yet — set a unit price before charging.
                </p>
              )}
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={clear}>
                  Clear
                </Button>
                <Button className="flex-1" disabled={unpriced} onClick={checkout}>
                  Charge {formatCurrency(total)}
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

                <div className="mt-1.5 text-right text-sm font-medium tabular-nums">
                  {formatCurrency(l.unitPrice * l.quantity)}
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