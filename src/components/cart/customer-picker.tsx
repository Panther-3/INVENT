"use client";

import { useState } from "react";
import { UserPlus, UserRound, X } from "lucide-react";
import { useCustomers } from "@/hooks/use-accounts";
import { useListKeys, useSearch } from "@/hooks/use-search";
import type { CustomerAccount } from "@/lib/accounts";
import { newId } from "@/lib/offline/queue";
import { customerText } from "@/lib/searchable";
import type { CartCustomer } from "@/store/cart-store";
import { cn, formatCurrency } from "@/lib/utils";

const NONE: CustomerAccount[] = [];
const plain = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Who is buying: one of the credit customers, someone new, or nobody in particular. */
export function CustomerPicker({ value, onChange }: { value: CartCustomer | null; onChange: (c: CartCustomer | null) => void }) {
  const customers = useCustomers().data ?? NONE;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<{ name: string; phone: string } | null>(null);

  const q = plain(query);
  const found = useSearch(customers, query, customerText, { rank: true });
  const matches = found.items.slice(0, 6);
  const exact = customers.some((c) => plain(c.name) === q);

  function choose(c: CartCustomer) {
    onChange(c);
    setQuery("");
    setOpen(false);
    setAdding(null);
  }

  const startAdding = () => setAdding(/^[\d+\s-]+$/.test(query) ? { name: "", phone: query } : { name: query, phone: "" });
  const picked = (c: CustomerAccount) => choose({ id: c.id, name: c.name, phone: c.phone, isNew: c.waiting });
  const { active, setActive, onKeyDown } = useListKeys(open ? matches.length + (exact ? 0 : 1) : 0, query, (i) =>
    matches[i] ? picked(matches[i]) : startAdding()
  );

  if (value) {
    const account = customers.find((c) => c.id === value.id);
    return (
      <div className="flex items-center gap-2">
        <span className="w-16 shrink-0 text-xs text-muted-foreground">Customer</span>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-brand/40 bg-brand/5 px-2.5 py-1.5">
          <UserRound className="size-4 shrink-0 text-brand" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-medium">{value.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {[value.phone, account ? (account.creditBalance > 0 ? `owes ${formatCurrency(account.creditBalance)}` : "owes nothing") : "new customer"]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <button onClick={() => onChange(null)} aria-label="Remove customer" className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-4" />
          </button>
        </div>
      </div>
    );
  }

  if (adding) {
    const name = adding.name.replace(/\s+/g, " ").trim();
    const clash = customers.find((c) => plain(c.name) === plain(name));
    const save = () =>
      name && choose(clash ? { id: clash.id, name: clash.name, phone: clash.phone } : { id: newId(), name, phone: adding.phone.trim(), isNew: true });
    return (
      <div className="space-y-2 rounded-md border border-border bg-muted/20 p-2.5">
        <p className="text-xs font-medium text-muted-foreground">New customer</p>
        <div className="grid grid-cols-2 gap-2">
          <input
            autoFocus
            value={adding.name}
            onChange={(e) => setAdding({ ...adding, name: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && save()}
            maxLength={120}
            placeholder="Full name"
            aria-label="New customer's name"
            className="h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-brand"
          />
          <input
            value={adding.phone}
            onChange={(e) => setAdding({ ...adding, phone: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && save()}
            maxLength={40}
            type="tel"
            placeholder="Phone number"
            aria-label="New customer's phone"
            className="h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-brand"
          />
        </div>
        {clash && <p className="text-xs text-warning">{clash.name} is already a customer{clash.phone && ` (${clash.phone})`}.</p>}
        <div className="flex justify-end gap-2">
          <button onClick={() => setAdding(null)} className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted">Cancel</button>
          <button onClick={save} disabled={!name} className="rounded-md bg-brand px-3 py-1 text-xs font-medium text-brand-foreground disabled:opacity-50">
            {clash ? `Use ${clash.name}` : "Use this customer"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-2"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <span className="w-16 shrink-0 text-xs text-muted-foreground">Customer</span>
      <div className="relative flex-1">
        <UserRound className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && open) {
              e.stopPropagation();
              setOpen(false);
            } else if (q || e.key !== "Enter") onKeyDown(e);
          }}
          placeholder="Walk-in, or search a name or phone"
          aria-label="Search customers"
          className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-2 text-sm outline-none focus:border-brand"
        />
        {open && (
          <div className="absolute bottom-full z-10 mb-1 max-h-64 w-full overflow-y-auto rounded-lg border border-border bg-card shadow-lg">
            {found.close && <p className="border-b border-border/60 px-3 py-2 text-xs text-muted-foreground">No exact match. The closest spelling:</p>}
            {matches.map((c, i) => (
              <button
                key={c.id}
                onClick={() => picked(c)}
                onMouseMove={() => setActive(i)}
                className={cn("flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm", i === active && "bg-muted")}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{c.phone || "No phone number"}</span>
                </span>
                <span className={cn("shrink-0 text-xs tabular-nums", c.creditBalance > 0 ? "text-destructive" : "text-muted-foreground")}>
                  {c.creditBalance > 0 ? `owes ${formatCurrency(c.creditBalance)}` : "settled"}
                </span>
              </button>
            ))}
            {!exact && (
              <button
                onClick={startAdding}
                onMouseMove={() => setActive(matches.length)}
                className={cn("flex w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-sm font-medium text-brand", active === matches.length && "bg-muted")}
              >
                <UserPlus className="size-4 shrink-0" />
                <span className="truncate">{q ? `New customer “${query.trim()}”` : "New customer"}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
