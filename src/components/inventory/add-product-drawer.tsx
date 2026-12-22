"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { useProductsStore } from "@/store/products-store";
import { useNotificationsStore } from "@/store/notifications-store";
import type { Product } from "@/types";

function Field({ label, children, required }: { label: string; children: React.ReactNode; required?: boolean }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </span>
      {children}
    </label>
  );
}

const inputCls =
  "h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30";

const BLANK = {
  name: "", sku: "", category: "", brand: "", subCategory: "", specifications: "",
  unitOfMeasure: "Piece", packaging: "Box", costPrice: "", sellingPrice: "", quantity: "", reorderLevel: "12",
};

export function ProductFormDrawer({
  open,
  onClose,
  categories,
  product,
}: {
  open: boolean;
  onClose: () => void;
  categories: string[];
  product?: Product | null;
}) {
  const addProduct = useProductsStore((s) => s.addProduct);
  const updateProduct = useProductsStore((s) => s.updateProduct);
  const notify = useNotificationsStore((s) => s.add);
  const isEdit = !!product;

  const [form, setForm] = useState(BLANK);
  const [error, setError] = useState("");

  // Prefill when opening for edit; reset when opening for add.
  useEffect(() => {
    if (!open) return;
    setError("");
    if (product) {
      setForm({
        name: product.name ?? "",
        sku: product.sku ?? "",
        category: product.category ?? "",
        brand: product.brand ?? "",
        subCategory: product.subCategory ?? "",
        specifications: product.specifications ?? "",
        unitOfMeasure: product.unitOfMeasure ?? "",
        packaging: product.packaging ?? "",
        costPrice: String(product.costPrice ?? ""),
        sellingPrice: String(product.sellingPrice ?? ""),
        quantity: String(product.quantity ?? ""),
        reorderLevel: String(product.reorderLevel ?? "12"),
      });
    } else {
      setForm(BLANK);
    }
  }, [open, product]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  function submit() {
    if (!form.name.trim()) return setError("Product name is required.");
    if (!form.category.trim()) return setError("Category is required.");
    const sellingPrice = Number(form.sellingPrice || 0);
    if (sellingPrice <= 0) return setError("Enter a selling price greater than 0.");

    const common = {
      name: form.name.trim(),
      sku: form.sku.trim(),
      category: form.category.trim(),
      brand: form.brand.trim() || null,
      subCategory: form.subCategory.trim() || null,
      specifications: form.specifications.trim() || null,
      unitOfMeasure: form.unitOfMeasure.trim() || null,
      packaging: form.packaging.trim() || null,
      costPrice: Number(form.costPrice || 0),
      sellingPrice,
      quantity: Number(form.quantity || 0),
      reorderLevel: Number(form.reorderLevel || 12),
    };

    if (isEdit && product) {
      updateProduct(product.id, { ...common, sku: common.sku || product.sku, priced: sellingPrice > 0, stockKnown: true });
    } else {
      addProduct({ ...common, department: null, source: "Manual entry" });
      notify({
        kind: "product",
        title: "Product added",
        body: `${common.name}${common.quantity ? ` · ${common.quantity} in stock` : ""}`,
        href: "/inventory",
      });
    }
    onClose();
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit product" : "Add product"}
      subtitle={isEdit ? product?.sku : "Create a new catalogue item"}
      footer={
        <div className="space-y-2">
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button className="flex-1" onClick={submit}>{isEdit ? "Save changes" : "Save product"}</Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Product name" required>
          <input className={inputCls} value={form.name} onChange={set("name")} placeholder="e.g. Brake Pad" />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Category" required>
            <input className={inputCls} list="cat-list" value={form.category} onChange={set("category")} placeholder="e.g. Brake System" />
            <datalist id="cat-list">
              {categories.map((c) => <option key={c} value={c} />)}
            </datalist>
          </Field>
          <Field label="Brand">
            <input className={inputCls} value={form.brand} onChange={set("brand")} placeholder="e.g. FTBGOLD" />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Sub-category">
            <input className={inputCls} value={form.subCategory} onChange={set("subCategory")} />
          </Field>
          <Field label="Specification">
            <input className={inputCls} value={form.specifications} onChange={set("specifications")} placeholder="e.g. CD2274" />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Unit of measure">
            <input className={inputCls} value={form.unitOfMeasure} onChange={set("unitOfMeasure")} />
          </Field>
          <Field label="Packaging">
            <input className={inputCls} value={form.packaging} onChange={set("packaging")} />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Cost price (₵)">
            <input type="number" min={0} step="0.01" className={inputCls} value={form.costPrice} onChange={set("costPrice")} placeholder="0.00" />
          </Field>
          <Field label="Selling price (₵)" required>
            <input type="number" min={0} step="0.01" className={inputCls} value={form.sellingPrice} onChange={set("sellingPrice")} placeholder="0.00" />
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Quantity">
            <input type="number" min={0} className={inputCls} value={form.quantity} onChange={set("quantity")} placeholder="0" />
          </Field>
          <Field label="Reorder at">
            <input type="number" min={0} className={inputCls} value={form.reorderLevel} onChange={set("reorderLevel")} />
          </Field>
          <Field label="SKU">
            <input className={inputCls} value={form.sku} onChange={set("sku")} placeholder={isEdit ? "" : "auto"} />
          </Field>
        </div>
      </div>
    </Drawer>
  );
}