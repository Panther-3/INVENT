"use client";

import { useCallback, useMemo, useState } from "react";
import { Plus, Download, Info, Pencil, Trash2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FromLink } from "@/components/shared/from-link";
import { CloseNote, NoMatches, SearchInput } from "@/components/shared/search-input";
import { useSearch } from "@/hooks/use-search";
import { productText } from "@/lib/searchable";
import { useProductsStore } from "@/store/products-store";
import { ProductFormDrawer } from "@/components/inventory/add-product-drawer";
import { DeviceStockImport } from "@/components/inventory/device-stock-import";
import { ProductsLoading } from "@/components/inventory/products-loading";
import { useAuthStore } from "@/store/auth-store";
import { can } from "@/lib/permissions";
import { record } from "@/lib/offline/sync";
import { formatCurrency, formatNumber, downloadCSV } from "@/lib/utils";
import type { Product } from "@/types";

type StatusFilter = "all" | "in" | "low" | "out";

// Stock status for a product: catalogue items (unknown stock) stand apart.
function statusOf(p: Product): "catalogue" | "in" | "low" | "out" {
  if (!p.stockKnown) return "catalogue";
  if (p.quantity <= 0) return "out";
  if (p.quantity <= p.reorderLevel) return "low";
  return "in";
}

export default function InventoryPage() {
  const products = useProductsStore((s) => s.products);
  const loaded = useProductsStore((s) => s.loaded);
  const canManage = useAuthStore((s) => can(s.user?.role, "inventory:manage"));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  const productCategories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).sort(),
    [products]
  );

  const inFilters = useMemo(
    () => products.filter((p) => (category === "All" || p.category === category) && (status === "all" || statusOf(p) === status)),
    [products, category, status]
  );
  const { items: filtered, close } = useSearch(inFilters, query, productText);
  const fromLink = useCallback((get: (key: string) => string | null) => {
    setQuery(get("q") ?? "");
    setCategory("All");
    setStatus("all");
  }, []);

  const unpriced = products.filter((p) => p.sellingPrice <= 0).length;
  const lowStock = products.filter((p) => p.stockKnown && p.quantity <= p.reorderLevel).length;
  const stockValue = products.reduce((sum, p) => sum + p.costPrice * p.quantity, 0);

  function openAdd() {
    setEditing(null);
    setFormOpen(true);
  }
  function openEdit(p: Product) {
    setEditing(p);
    setFormOpen(true);
  }
  function del(p: Product) {
    if (confirm(`Delete "${p.name}" (${p.sku}) for everyone? Past sales of it are kept.`)) {
      void record("product.delete", { productId: p.id, sku: p.sku, name: p.name });
    }
  }

  function exportCsv() {
    downloadCSV(
      "inventory.csv",
      ["Code", "Barcode", "Name", "Brand", "Category", "Sub-category", "Specification", "Unit", "Packaging", "Cost", "Price", "Qty"],
      filtered.map((p) => [
        p.sku, p.barcode ?? "", p.name, p.brand ?? "", p.category, p.subCategory ?? "", p.specifications ?? "",
        p.unitOfMeasure ?? "", p.packaging ?? "", p.costPrice, p.sellingPrice, p.quantity,
      ])
    );
  }

  if (!loaded) return <ProductsLoading />;

  return (
    <div className="space-y-6">
      <FromLink onLink={fromLink} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Inventory</h1>
          <p className="text-sm text-muted-foreground">
            {formatNumber(products.length)} products · <span className="text-warning">{lowStock} low on stock</span> · stock value {formatCurrency(stockValue)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="size-4" /> Export
          </Button>
          {canManage && (
            <Button size="sm" onClick={openAdd}>
              <Plus className="size-4" /> Add product
            </Button>
          )}
        </div>
      </div>

      {canManage && <DeviceStockImport />}

      {unpriced > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>{formatNumber(unpriced)} products still need a selling price set.</p>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <SearchInput value={query} onChange={setQuery} placeholder="Search name, code, barcode, brand, spec…" className="min-w-[220px] flex-1" />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-brand"
          >
            <option value="All">All categories</option>
            {productCategories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-brand"
          >
            <option value="all">All statuses</option>
            <option value="in">In stock</option>
            <option value="low">Low stock</option>
            <option value="out">Out of stock</option>
          </select>
          <span className="ml-auto text-xs text-muted-foreground">{formatNumber(filtered.length)} shown</span>
        </div>

        <CloseNote show={close} query={query} className="border-b border-border px-4 py-2.5" />

        {/* Spreadsheet-style table: single-line rows, horizontal scroll on narrow screens */}
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground [&>th]:whitespace-nowrap [&>th]:border-b [&>th]:border-border [&>th]:bg-muted [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
                <th>Product</th>
                <th>Brand</th>
                <th>Category</th>
                <th>Sub-category</th>
                <th>Specification</th>
                <th>Unit</th>
                <th>Code</th>
                <th className="text-right">Cost</th>
                <th className="text-right">Price</th>
                <th className="text-right">In stock</th>
                <th>Status</th>
                {canManage && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="[&>tr>td]:whitespace-nowrap [&>tr>td]:border-b [&>tr>td]:border-border/50 [&>tr>td]:px-4 [&>tr>td]:py-2.5">
              {filtered.map((p) => {
                const unit = [p.unitOfMeasure, p.packaging].filter(Boolean).join(" · ");
                const out = p.quantity <= 0;
                const low = !out && p.quantity <= p.reorderLevel;
                return (
                  <tr key={p.id} className="even:bg-muted/20 hover:bg-brand/5">
                    <td className="max-w-[240px] truncate font-medium" title={p.name}>{p.name}</td>
                    <td className="text-muted-foreground">{p.brand ?? "—"}</td>
                    <td className="text-muted-foreground">{p.category}</td>
                    <td className="max-w-[160px] truncate text-muted-foreground" title={p.subCategory ?? ""}>{p.subCategory ?? "—"}</td>
                    <td className="max-w-[180px] truncate text-muted-foreground" title={p.specifications ?? ""}>{p.specifications ?? "—"}</td>
                    <td className="text-muted-foreground">{unit || "—"}</td>
                    <td className="font-mono text-xs text-muted-foreground" title={p.barcode ? `Barcode ${p.barcode}` : undefined}>
                      {p.sku}
                      {p.barcode && <span className="block text-[11px]">{p.barcode}</span>}
                    </td>
                    <td className="text-right tabular-nums text-muted-foreground">{formatCurrency(p.costPrice)}</td>
                    <td className="text-right font-medium tabular-nums">{formatCurrency(p.sellingPrice)}</td>
                    <td className="text-right tabular-nums">
                      <span className={out ? "text-destructive" : low ? "text-warning" : "text-foreground"}>
                        {(low || out) && <AlertTriangle className="mr-1 inline size-3.5 align-[-2px]" />}
                        {formatNumber(p.quantity)}
                      </span>
                    </td>
                    <td>
                      {!p.stockKnown ? (
                        <Badge variant="muted">Catalogue</Badge>
                      ) : (
                        <Badge variant={out ? "destructive" : low ? "warning" : "success"}>
                          {out ? "Out of stock" : low ? "Low stock" : "In stock"}
                        </Badge>
                      )}
                    </td>
                    {canManage && <td>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openEdit(p)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                          aria-label={`Edit ${p.name}`}
                        >
                          <Pencil className="size-4" />
                        </button>
                        <button
                          onClick={() => del(p)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label={`Delete ${p.name}`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </td>}
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={canManage ? 12 : 11} className="px-5 py-12 text-center text-muted-foreground">
                    <NoMatches
                      query={query}
                      what={category === "All" && status === "all" ? "products" : "products in these filters"}
                      onClear={() => {
                        setQuery("");
                        setCategory("All");
                        setStatus("all");
                      }}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <ProductFormDrawer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        categories={productCategories}
        product={editing}
      />
    </div>
  );
}