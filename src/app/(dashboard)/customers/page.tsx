"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Download,
  Users,
  CreditCard,
  Banknote,
  Wallet,
  Phone,
  Mail,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Drawer } from "@/components/ui/drawer";
import { customerPurchases, type Customer } from "@/lib/mock-data";
import { useCustomersStore, type Payment } from "@/store/customers-store";
import { useNotificationsStore } from "@/store/notifications-store";
import { record } from "@/lib/outbox";
import { formatCurrency, formatNumber, cn, downloadCSV } from "@/lib/utils";

type Segment = "all" | "owing" | "settled" | "vip";

// Stable reference so the store selector doesn't return a fresh [] each render.
const EMPTY_PAYMENTS: Payment[] = [];

const SEGMENTS: { value: Segment; label: string }[] = [
  { value: "all", label: "All" },
  { value: "owing", label: "Owing" },
  { value: "settled", label: "Settled" },
  { value: "vip", label: "VIP" },
];

function tierOf(spent: number) {
  if (spent >= 4000) return { label: "Gold", variant: "warning" as const };
  if (spent >= 1500) return { label: "Silver", variant: "muted" as const };
  return { label: "Bronze", variant: "outline" as const };
}

function inSegment(c: Customer, seg: Segment) {
  if (seg === "owing") return c.creditBalance > 0;
  if (seg === "settled") return c.creditBalance <= 0;
  if (seg === "vip") return c.totalSpent >= 2000;
  return true;
}

export default function CustomersPage() {
  const customers = useCustomersStore((s) => s.customers);
  const payments = useCustomersStore((s) => s.payments);
  const addCustomer = useCustomersStore((s) => s.addCustomer);
  const notifyAdd = useNotificationsStore((s) => s.add);

  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<Segment>("all");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", phone: "", email: "", openingBalance: "" });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter(
      (c) =>
        inSegment(c, segment) &&
        (!q || c.name.toLowerCase().includes(q) || c.phone.includes(q) || c.email.toLowerCase().includes(q))
    );
  }, [customers, query, segment]);

  const totalOutstanding = customers.reduce((s, c) => s + c.creditBalance, 0);
  const owingCount = customers.filter((c) => c.creditBalance > 0).length;
  const totalCollected = Object.values(payments)
    .flat()
    .reduce((s, p) => s + p.amount, 0);

  function submitCustomer() {
    if (!draft.name.trim()) return;
    addCustomer({
      name: draft.name.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim(),
      openingBalance: Number(draft.openingBalance || 0),
    });
    notifyAdd({
      kind: "customer",
      title: "Customer added",
      body: draft.name.trim(),
      href: "/customers",
    });
    setDraft({ name: "", phone: "", email: "", openingBalance: "" });
    setAdding(false);
  }

  function exportCsv() {
    downloadCSV(
      "credit-customers",
      ["Name", "Phone", "Email", "Total spent", "Orders", "Outstanding", "Last purchase"],
      filtered.map((c) => [c.name, c.phone, c.email, c.totalSpent, c.orders, c.creditBalance, c.lastPurchase])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Credit customers</h1>
          <p className="text-sm text-muted-foreground">People we supply on credit — track what each owes and record repayments.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="size-4" /> Export
          </Button>
          <Button size="sm" onClick={() => setAdding((a) => !a)}>
            {adding ? <X className="size-4" /> : <Plus className="size-4" />}
            {adding ? "Cancel" : "Add customer"}
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi icon={Users} label="Total customers" value={formatNumber(customers.length)} />
        <Kpi icon={CreditCard} label="Owing" value={formatNumber(owingCount)} />
        <Kpi icon={Banknote} label="Total outstanding" value={formatCurrency(totalOutstanding)} tone={totalOutstanding > 0 ? "destructive" : undefined} />
        <Kpi icon={Wallet} label="Collected" value={formatCurrency(totalCollected)} tone="brand" />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, phone, or email…"
              className="h-9 w-full rounded-lg border border-input bg-muted/40 pl-9 pr-3 text-sm outline-none focus:border-brand focus:bg-background"
            />
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/50 p-1">
            {SEGMENTS.map((s) => (
              <button
                key={s.value}
                onClick={() => setSegment(s.value)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  s.value === segment ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {adding && (
          <div className="grid gap-3 border-b border-border bg-muted/20 p-4 sm:grid-cols-[2fr_1fr_2fr_1fr_auto]">
            <Input placeholder="Full name" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
            <Input placeholder="Phone" value={draft.phone} onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))} />
            <Input placeholder="Email" type="email" value={draft.email} onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))} />
            <Input placeholder="Opening balance ₵" type="number" min={0} value={draft.openingBalance} onChange={(e) => setDraft((d) => ({ ...d, openingBalance: e.target.value }))} />
            <Button onClick={submitCustomer}>Add</Button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 font-medium">Customer</th>
                <th className="px-5 py-3 font-medium">Tier</th>
                <th className="px-5 py-3 text-right font-medium">Total spent</th>
                <th className="px-5 py-3 text-right font-medium">Orders</th>
                <th className="px-5 py-3 text-right font-medium">Outstanding</th>
                <th className="px-5 py-3 font-medium">Last seen</th>
                <th className="px-5 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const tier = tierOf(c.totalSpent);
                return (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className="cursor-pointer border-b border-border/60 last:border-0 hover:bg-muted/40"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex size-8 items-center justify-center rounded-full bg-brand/10 text-xs font-semibold text-brand">
                          {c.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium">{c.name}</p>
                          <p className="text-xs text-muted-foreground">{c.phone}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3"><Badge variant={tier.variant}>{tier.label}</Badge></td>
                    <td className="px-5 py-3 text-right font-medium tabular-nums">{formatCurrency(c.totalSpent)}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">{c.orders}</td>
                    <td className={cn("px-5 py-3 text-right tabular-nums", c.creditBalance > 0 ? "font-medium text-destructive" : "text-muted-foreground")}>
                      {c.creditBalance > 0 ? formatCurrency(c.creditBalance) : "Settled"}
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">{c.lastPurchase}</td>
                    <td className="px-5 py-3 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={c.creditBalance <= 0}
                        onClick={(e) => { e.stopPropagation(); setSelectedId(c.id); }}
                      >
                        Take payment
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="px-5 py-12 text-center text-muted-foreground">No customers match your filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <CustomerDrawer customerId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  );
}

function Kpi({ icon: Icon, label, value, tone }: { icon: typeof Users; label: string; value: string; tone?: "brand" | "destructive" }) {
  return (
    <Card className="p-5">
      <div className={cn("flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground", tone === "brand" && "bg-brand/10 text-brand", tone === "destructive" && "bg-destructive/10 text-destructive")}>
        <Icon className="size-[18px]" />
      </div>
      <p className={cn("mt-3 text-2xl font-semibold tracking-tight tabular-nums", tone === "destructive" && "text-destructive")}>{value}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">{label}</p>
    </Card>
  );
}

function CustomerDrawer({ customerId, onClose }: { customerId: string | null; onClose: () => void }) {
  const customer = useCustomersStore((s) => s.customers.find((c) => c.id === customerId) ?? null);
  const paymentList = useCustomersStore((s) => (customerId ? s.payments[customerId] : undefined)) ?? EMPTY_PAYMENTS;
  const recordPayment = useCustomersStore((s) => s.recordPayment);
  const notify = useNotificationsStore((s) => s.add);

  const history = customerId ? customerPurchases[customerId] ?? [] : [];
  const tier = customer ? tierOf(customer.totalSpent) : null;

  const [amount, setAmount] = useState("");
  useEffect(() => setAmount(""), [customerId]);

  function pay(value: number) {
    if (!customer || value <= 0) return;
    const applied = Math.min(value, customer.creditBalance);
    recordPayment(customer.id, value);
    setAmount("");
    if (applied > 0) {
      record("/api/payments", { type: "CUSTOMER", partyName: customer.name, amount: applied });
      notify({
        kind: "payment",
        title: "Payment received",
        body: `${customer.name} paid ${formatCurrency(applied)}`,
        href: "/customers",
      });
    }
  }

  return (
    <Drawer
      open={!!customer}
      onClose={onClose}
      title={customer?.name}
      subtitle={customer ? `${customer.orders} orders · ${customer.phone}` : undefined}
    >
      {customer && (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            {tier && <Badge variant={tier.variant}>{tier.label}</Badge>}
            <Badge variant={customer.creditBalance > 0 ? "destructive" : "success"}>
              {customer.creditBalance > 0 ? `Owes ${formatCurrency(customer.creditBalance)}` : "Settled"}
            </Badge>
          </div>

          {/* Take payment */}
          <div className="rounded-lg border border-border p-4">
            <div className="flex items-baseline justify-between">
              <p className="text-sm font-semibold">Outstanding</p>
              <p className={cn("text-xl font-bold tabular-nums", customer.creditBalance > 0 ? "text-destructive" : "text-success")}>
                {formatCurrency(customer.creditBalance)}
              </p>
            </div>
            {customer.creditBalance > 0 && (
              <div className="mt-3 flex gap-2">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₵</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    max={customer.creditBalance}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Amount received"
                    className="h-9 w-full rounded-lg border border-input bg-background pl-7 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30"
                  />
                </div>
                <Button variant="outline" onClick={() => pay(Number(amount || 0))} disabled={Number(amount || 0) <= 0}>
                  Record
                </Button>
                <Button onClick={() => pay(customer.creditBalance)}>Pay full</Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Stat label="Total spent" value={formatCurrency(customer.totalSpent)} />
            <Stat label="Orders" value={formatNumber(customer.orders)} />
          </div>

          <div className="space-y-2 rounded-lg border border-border p-4 text-sm">
            <p className="flex items-center gap-2 text-muted-foreground"><Phone className="size-4" /> {customer.phone || "—"}</p>
            <p className="flex items-center gap-2 text-muted-foreground"><Mail className="size-4" /> {customer.email || "—"}</p>
          </div>

          {paymentList.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold">Payments received</h3>
              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full text-sm">
                  <tbody>
                    {paymentList.map((p) => (
                      <tr key={p.id} className="border-b border-border/60 last:border-0">
                        <td className="px-3 py-2 text-muted-foreground">{p.date}</td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums text-success">+{formatCurrency(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div>
            <h3 className="mb-2 text-sm font-semibold">Purchase history</h3>
            {history.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">No recorded purchases yet.</p>
            ) : (
              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full text-sm">
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.ref} className="border-b border-border/60 last:border-0">
                        <td className="px-3 py-2">
                          <p className="font-medium">{h.ref}</p>
                          <p className="text-xs text-muted-foreground">{h.date} · {h.items} items · {h.method}</p>
                        </td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums">{formatCurrency(h.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}