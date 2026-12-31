"use client";

import { useState } from "react";
import { SearchInput } from "@/components/shared/search-input";
import { useListKeys, useSearch } from "@/hooks/use-search";
import { byCode } from "@/lib/search";
import { productText } from "@/lib/searchable";
import { useProductsStore } from "@/store/products-store";
import type { Product } from "@/types";
import { cn } from "@/lib/utils";

interface ProductPickerProps {
  placeholder: string;
  onPick: (p: Product) => void;
  detail: (p: Product) => string; // under the name
  right: (p: Product) => string;
  /** Listed before the others, such as what this supplier sells. */
  first?: Set<string>;
}

/** Find a product by typing or scanning, and add it to the form. */
export function ProductPicker({ placeholder, onPick, detail, right, first }: ProductPickerProps) {
  const products = useProductsStore((s) => s.products);
  const [query, setQuery] = useState("");
  const { items, close } = useSearch(products, query, productText, { rank: true });
  const typed = query.trim();
  const shown = typed
    ? [...items].sort((a, b) => Number(first?.has(b.id) ?? false) - Number(first?.has(a.id) ?? false)).slice(0, 8)
    : [];

  function pick(p: Product) {
    onPick(p);
    setQuery("");
  }
  const { active, setActive, onKeyDown } = useListKeys(shown.length, query, (i) =>
    // A scanned code always means exactly that product.
    pick(byCode(products, query, (p) => [p.barcode, p.sku]) ?? shown[i])
  );

  return (
    <div className="relative">
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={placeholder}
        inputClassName="bg-background"
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.select(); // if nothing was found, the next scan replaces it
          }
          onKeyDown(e);
        }}
      />
      {typed && (
        <div className="absolute z-10 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-card shadow-lg">
          {(close || shown.length === 0) && (
            <p className="border-b border-border/60 px-3 py-2 text-xs text-muted-foreground last:border-0">
              {close ? "No exact match. The closest spelling:" : `No product matches “${typed}”.`}
            </p>
          )}
          {shown.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => pick(p)}
              onMouseMove={() => setActive(i)}
              className={cn("flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm", i === active && "bg-muted")}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{p.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{detail(p)}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{right(p)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
