"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Product } from "@/types";
import { products as seed } from "@/lib/mock-data";

export type NewProduct = Omit<Product, "id" | "priced" | "stockKnown"> & { id?: string };

interface ProductsState {
  products: Product[];
  addProduct: (p: NewProduct) => Product;
  updateProduct: (id: string, patch: Partial<Product>) => void;
  adjustStock: (id: string, delta: number) => void;
  removeProduct: (id: string) => void;
  reset: () => void;
}

export const useProductsStore = create<ProductsState>()(
  persist(
    (set) => ({
      products: seed,
      addProduct: (p) => {
        const id = p.id?.trim() || `NEW-${Date.now().toString().slice(-6)}`;
        const product: Product = {
          ...p,
          id,
          sku: p.sku?.trim() || id,
          priced: p.sellingPrice > 0,
          stockKnown: true,
        };
        set((s) => ({ products: [product, ...s.products] }));
        return product;
      },
      updateProduct: (id, patch) =>
        set((s) => ({ products: s.products.map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
      adjustStock: (id, delta) =>
        set((s) => ({
          products: s.products.map((x) =>
            x.id === id ? { ...x, quantity: Math.max(0, x.quantity + delta), stockKnown: true } : x
          ),
        })),
      removeProduct: (id) => set((s) => ({ products: s.products.filter((x) => x.id !== id) })),
      reset: () => set({ products: seed }),
    }),
    { name: "businessflow-products", version: 1 }
  )
);