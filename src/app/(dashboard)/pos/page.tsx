"use client";

import { useMemo, useState } from "react";
import { Search, Check, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useProductsStore } from "@/store/products-store";
import { ProductsLoading } from "@/components/inventory/products-loading";
import { useCartStore } from "@/store/cart-store";
import { useUIStore } from "@/store/ui-store";
import { useAuthStore } from "@/store/auth-store";
import { isSalesperson } from "@/lib/roles";
import { formatCurrency, cn } from "@/lib/utils";

export default function PosPage() {
  const products = useProductsStore((s) => s.products);
  const loaded = useProductsStore((s) => s.loaded);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [added, setAdded] = useState<string | null>(null);

  const productCategories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).sort(),
    [products]
  );

  const role = useAuthStore((s) => s.user?.role);
  const salesperson = isSalesperson(role);
  const addItem = useCartStore((s) => s.addItem);
  const cartCount = useCartStore((s) => s.lines.reduce((n, l) => n + l.quantity, 0));
  const toggleCart = useUIStore((s) => s.toggleCart);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(
      (p) =>
        (category === "All" || p.category === category) &&
        (!q ||
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.brand ?? "").toLowerCase().includes(q))
    );
  }, [products, query, category]);

  function handleAdd(id: string) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    addItem({ productId: p.id, name: p.name, brand: p.brand, unitPrice: p.sellingPrice });
    setAdded(id);
    setTimeout(() => setAdded((cur) => (cur === id ? null : cur)), 800);
  }

  if (!loaded) return <ProductsLoading />;

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Point of Sale</h1>
          <p className="text-sm text-muted-foreground">
            Tap a product to add it to the cart. Prices can be set per line in the cart.
          </p>
        </div>
        {salesperson ? (
          <Button onClick={toggleCart}>
            <ShoppingCart className="size-4" /> Cart · {cartCount}
          </Button>
        ) : (
          <p className="rounded-md bg-muted px-3 py-1.5 text-xs text-muted-foreground">
            Cart & checkout are available to salesperson accounts.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Scan barcode or search name, code, brand…"
            className="h-11 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30"
            autoFocus
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-11 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-brand"
        >
          <option value="All">All categories</option>
          {productCategories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-3 overflow-y-auto pr-1 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
        {filtered.map((p) => {
          const justAdded = added === p.id;
          return (
            <button
              key={p.id}
              onClick={() => handleAdd(p.id)}
              className={cn(
                "flex flex-col rounded-xl border bg-card p-3 text-left transition-all hover:border-brand hover:shadow-sm active:scale-[0.98]",
                justAdded ? "border-brand ring-2 ring-brand/30" : "border-border"
              )}
            >
              <div className="mb-2 flex h-14 items-center justify-center rounded-lg bg-muted px-2 text-center text-[11px] leading-tight text-muted-foreground">
                {p.category}
              </div>
              <p className="line-clamp-2 text-sm font-medium leading-tight">{p.name}</p>
              {p.brand && <p className="mt-0.5 truncate text-xs text-muted-foreground">{p.brand}</p>}
              <div className="mt-auto flex items-center justify-between pt-2">
                <span className={cn("text-sm font-semibold", p.sellingPrice > 0 ? "text-brand" : "text-muted-foreground")}>
                  {p.sellingPrice > 0 ? formatCurrency(p.sellingPrice) : "Set price"}
                </span>
                {justAdded ? (
                  <Check className="size-4 text-brand" />
                ) : (
                  <span className={cn("text-xs tabular-nums", p.quantity <= 0 ? "text-destructive" : "text-muted-foreground")}>
                    {p.quantity <= 0 ? "Out" : `${p.quantity} left`}
                  </span>
                )}
              </div>
            </button>
          );
        })}
        {filtered.length === 0 && (
          <p className="col-span-full py-12 text-center text-sm text-muted-foreground">
            No products match your search.
          </p>
        )}
      </div>
    </div>
  );
}
