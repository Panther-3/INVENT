"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { newId } from "@/lib/offline/queue";
import { record } from "@/lib/offline/sync";
import { PRODUCT_FIELDS, type FieldValue, type ProductField } from "@/lib/sync";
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
  name: "", sku: "", barcode: "", category: "", brand: "", subCategory: "", specifications: "",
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
  const notify = useNotificationsStore((s) => s.add);
  const isEdit = !!product;

  const [form, setForm] = useState(BLANK);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Prefill when opening for edit; reset when opening for add.
  useEffect(() => {
    if (!open) return;
    setError("");
    if (product) {
      setForm({
        name: product.name ?? "",
        sku: product.sku ?? "",
        barcode: product.barcode ?? "",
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

  async function submit() {
    if (saving) return;
    if (!form.name.trim()) return setError("Product name is required.");
    if (!form.category.trim()) return setError("Category is required.");
    const sellingPrice = Number(form.sellingPrice || 0);
    if (sellingPrice <= 0) return setError("Enter a selling price greater than 0.");
    if (!Number.isInteger(Number(form.quantity || 0))) return setError("Quantity must be a whole number.");
    if (!Number.isInteger(Number(form.reorderLevel || 0))) return setError("The reorder level must be a whole number.");

    const common = {
      name: form.name.trim(),
      sku: form.sku.trim(),
      barcode: form.barcode.trim() || null,
      category: form.category.trim(),
      brand: form.brand.trim() || null,
      subCategory: form.subCategory.trim() || null,
      specifications: form.specifications.trim() || null,
      unitOfMeasure: form.unitOfMeasure.trim() || null,
      packaging: form.packaging.trim() || null,
      costPrice: Number(form.costPrice || 0),
      sellingPrice,
      quantity: Number(form.quantity || 0),
      reorderLevel: form.reorderLevel.trim() === "" ? 12 : Number(form.reorderLevel),
    };

    setError("");
    if (isEdit && product) {
      // Send only what was changed, with what it was before, so edits other people
      // made to the rest of this product are never undone. Stock goes as the
      // difference, so sales made meanwhile still count.
      const { quantity, ...fields } = { ...common, sku: common.sku || product.sku };
      const changes: Partial<Record<ProductField, { from: FieldValue; to: FieldValue }>> = {};
      for (const key of Object.keys(PRODUCT_FIELDS) as ProductField[]) {
        const from = (product[key] ?? null) as FieldValue;
        const to = fields[key] as FieldValue;
        if ((from ?? "") !== (to ?? "")) changes[key] = { from, to };
      }
      const delta = quantity - product.quantity;
      if (Object.keys(changes).length === 0 && delta === 0) return onClose();
      setSaving(true);
      const result = await record(
        "product.update",
        { productId: product.id, sku: product.sku, changes, ...(delta ? { stock: { delta, counted: quantity } } : {}) },
        { keepRejected: false }
      );
      setSaving(false);
      if (result.status === "rejected") return setError(result.error);
    } else {
      setSaving(true);
      const sku = common.sku || `NEW-${newId().slice(0, 6).toUpperCase()}`;
      const result = await record("product.create", { ...common, sku, source: "Manual entry" }, { keepRejected: false });
      setSaving(false);
      if (result.status === "rejected") return setError(result.error);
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
            <Button className="flex-1" onClick={submit} disabled={saving}>{saving ? "Saving…" : isEdit ? "Save changes" : "Save product"}</Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Product name" required>
          <input className={inputCls} value={form.name} onChange={set("name")} placeholder="e.g. Brake Pad" />
        </Field>

        <Field label="Barcode">
          <input
            className={inputCls}
            value={form.barcode}
            onChange={set("barcode")}
            // Scanners press Enter after the code.
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            placeholder="Click here and scan the pack, or type the number"
            autoComplete="off"
          />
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
          <Field label={isEdit ? "Quantity counted" : "Quantity"}>
            <input type="number" min={0} step="1" className={inputCls} value={form.quantity} onChange={set("quantity")} placeholder="0" />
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