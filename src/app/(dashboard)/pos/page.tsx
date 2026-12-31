"use client";

import { useCallback, useMemo, useState } from "react";
import { Check, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FromLink } from "@/components/shared/from-link";
import { CloseNote, NoMatches, SearchInput } from "@/components/shared/search-input";
import { useSearch } from "@/hooks/use-search";
import { byCode } from "@/lib/search";
import { productText } from "@/lib/searchable";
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

  const inCategory = useMemo(
    () => (category === "All" ? products : products.filter((p) => p.category === category)),
    [products, category]
  );
  const { items: filtered, close } = useSearch(inCategory, query, productText, { rank: true });
  const [scanned, setScanned] = useState("");
  const fromLink = useCallback((get: (key: string) => string | null) => {
    setQuery(get("q") ?? "");
    setCategory("All");
    setScanned("");
  }, []);

  /** Enter, which a scanner presses by itself: add the product with exactly this code, or the only one left. */
  function enter() {
    const p = byCode(products, query, (x) => [x.barcode, x.sku]) ?? (filtered.length === 1 && !close ? filtered[0] : null);
    if (!p) return;
    handleAdd(p.id);
    setScanned(p.name);
    setQuery("");
  }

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
            Your role can&apos;t sell from the cart.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          value={query}
          onChange={(v) => {
            setQuery(v);
            setScanned("");
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            enter();
            e.currentTarget.select(); // if it is not in the shop, the next scan replaces it
          }}
          placeholder="Scan barcode or search name, code, brand…"
          className="min-w-[220px] flex-1"
          inputClassName="h-11 bg-background focus:ring-2 focus:ring-ring/30"
          autoFocus
        />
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

      <FromLink onLink={fromLink} />
      {scanned && <p className="-mt-1 text-sm text-success" role="status">Added to the cart: {scanned}</p>}
      <CloseNote show={close} query={query} className="-mt-1" />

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
          <div className="col-span-full py-12 text-center">
            <NoMatches
              query={query}
              what={category === "All" ? "products" : `products in ${category}`}
              onClear={() => {
                setQuery("");
                setCategory("All");
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
