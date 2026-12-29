"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
  Loader2,
  CloudOff,
  Printer,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Drawer } from "@/components/ui/drawer";
import { QueryState } from "@/components/shared/query-state";
import { useCustomer, useCustomers, useRefreshAccounts } from "@/hooks/use-accounts";
import { useNotificationsStore } from "@/store/notifications-store";
import { useAuthStore } from "@/store/auth-store";
import { can } from "@/lib/permissions";
import { useConnected } from "@/hooks/use-connected";
import { send, ServerUnreachable } from "@/lib/http";
import { enqueue, flushQueue, queueChanged } from "@/lib/offline/sync";
import { onCredit } from "@/lib/sales";
import { COMPANY_NAME } from "@/lib/brand";
import { ReceiptModal, type Receipt } from "@/components/cart/receipt-modal";
import { newId } from "@/lib/outbox";
import { PAY_METHODS, type CustomerAccount, type CustomerPayment, type CustomerPurchase } from "@/lib/accounts";
import { formatCurrency, formatNumber, formatPastTime, cn, downloadCSV } from "@/lib/utils";

type Segment = "all" | "owing" | "settled" | "vip";

const SEGMENTS: { value: Segment; label: string }[] = [
  { value: "all", label: "All" },
  { value: "owing", label: "Owing" },
  { value: "settled", label: "Settled" },
  { value: "vip", label: "VIP" },
];

const EMPTY: CustomerAccount[] = [];

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function tierOf(spent: number) {
  if (spent >= 4000) return { label: "Gold", variant: "warning" as const };
  if (spent >= 1500) return { label: "Silver", variant: "muted" as const };
  return { label: "Bronze", variant: "outline" as const };
}

function inSegment(c: CustomerAccount, seg: Segment) {
  if (seg === "owing") return c.creditBalance > 0;
  if (seg === "settled") return c.creditBalance <= 0;
  if (seg === "vip") return c.totalSpent >= 2000;
  return true;
}

/** Opens the customer a notification points to (/customers?open=…). */
function OpenFromLink({ onOpen }: { onOpen: (id: string) => void }) {
  const id = useSearchParams().get("open");
  const router = useRouter();
  useEffect(() => {
    if (!id) return;
    onOpen(id);
    router.replace("/customers"); // so the same link works again
  }, [id, onOpen, router]);
  return null;
}

export default function CustomersPage() {
  const { data, error, refetch, isPending, dataUpdatedAt } = useCustomers();
  const customers = data ?? EMPTY;
  const refresh = useRefreshAccounts();
  const canManage = useAuthStore((s) => can(s.user?.role, "customers:manage"));
  const notifyAdd = useNotificationsStore((s) => s.add);

  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<Segment>("all");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", phone: "", email: "", openingBalance: "" });
  const [addError, setAddError] = useState("");
  const [saving, setSaving] = useState(false);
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
  const totalCollected = customers.reduce((s, c) => s + c.collected, 0);

  async function submitCustomer() {
    const name = draft.name.trim();
    if (!name) return setAddError("Enter the customer's name.");
    const openingBalance = draft.openingBalance.trim() === "" ? 0 : Number(draft.openingBalance);
    if (!(openingBalance >= 0)) return setAddError("The opening balance must be 0 or more.");
    setSaving(true);
    setAddError("");
    try {
      await send("POST", "/api/customers", { name, phone: draft.phone.trim(), email: draft.email.trim(), openingBalance });
      await refresh();
      notifyAdd({ kind: "customer", title: "Customer added", body: name, href: "/customers" });
      setDraft({ name: "", phone: "", email: "", openingBalance: "" });
      setAdding(false);
    } catch (e) {
      setAddError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    downloadCSV(
      "credit-customers",
      ["Name", "Phone", "Email", "Total spent", "Orders", "Outstanding", "Collected"],
      filtered.map((c) => [c.name, c.phone, c.email, c.totalSpent, c.orders, c.creditBalance, c.collected])
    );
  }

  return (
    <div className="space-y-6">
      <Suspense fallback={null}>
        <OpenFromLink onOpen={setSelectedId} />
      </Suspense>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Credit customers</h1>
          <p className="text-sm text-muted-foreground">People we supply on credit — track what each owes and record repayments.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!data}>
            <Download className="size-4" /> Export
          </Button>
          {canManage && (
            <Button
              size="sm"
              onClick={() => {
                setAdding((a) => !a);
                setAddError("");
              }}
            >
              {adding ? <X className="size-4" /> : <Plus className="size-4" />}
              {adding ? "Cancel" : "Add customer"}
            </Button>
          )}
        </div>
      </div>

      {!data ? (
        <QueryState error={isPending ? null : error} onRetry={() => refetch()} />
      ) : (
        <>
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
              <div className="space-y-2 border-b border-border bg-muted/20 p-4">
                <div className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr_1fr_auto]">
                  <Input placeholder="Full name" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
                  <Input placeholder="Phone" value={draft.phone} onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))} />
                  <Input placeholder="Email" type="email" value={draft.email} onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))} />
                  <Input placeholder="Opening balance ₵" type="number" min={0} value={draft.openingBalance} onChange={(e) => setDraft((d) => ({ ...d, openingBalance: e.target.value }))} />
                  <Button onClick={submitCustomer} disabled={saving}>
                    {saving && <Loader2 className="size-4 animate-spin" />} Add
                  </Button>
                </div>
                {addError && <p className="text-xs text-destructive">{addError}</p>}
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
                            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand/10 text-xs font-semibold text-brand">
                              {c.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                            </div>
                            <div>
                              <p className="font-medium">
                                {c.name}
                                {c.waiting && <Badge variant="warning" className="ml-2">Waiting to send</Badge>}
                              </p>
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
                    <tr>
                      <td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">
                        {customers.length === 0 ? "No customers yet." : "No customers match your filters."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <CustomerDrawer
        customerId={selectedId}
        fallback={customers.find((c) => c.id === selectedId) ?? null}
        listReadAt={dataUpdatedAt}
        onClose={() => setSelectedId(null)}
      />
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

function CustomerDrawer({
  customerId,
  fallback,
  listReadAt,
  onClose,
}: {
  customerId: string | null;
  fallback: CustomerAccount | null;
  listReadAt: number;
  onClose: () => void;
}) {
  const detail = useCustomer(customerId);
  const refresh = useRefreshAccounts();
  const notify = useNotificationsStore((s) => s.add);
  // The freshest figures we have: the detail once loaded, else the list row.
  const customer = detail.customer ?? fallback;
  const { payments, purchases } = detail;
  const user = useAuthStore((s) => s.user);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const savedCopy = useRef<Receipt | null>(null); // the balance receipt already kept, so printing twice saves once
  const connected = useConnected();
  const tier = customer ? tierOf(customer.totalSpent) : null;

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState(PAY_METHODS[0]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean; receipt?: Receipt } | null>(null);
  // One id per payment attempt, kept until it's saved, so a retry never pays twice.
  const pendingId = useRef<string | null>(null);

  useEffect(() => {
    setAmount("");
    setMessage(null);
    pendingId.current = null;
  }, [customerId]);

  const seen = detail.readAt ?? listReadAt;
  const asOf = !connected && seen ? `As known on this device at ${formatPastTime(seen)}.` : undefined;
  const paper = (extra: Partial<Receipt> & Pick<Receipt, "title">): Receipt => ({
    dateTime: new Date().toLocaleString("en-GB"),
    business: user?.businessName ?? COMPANY_NAME,
    cashier: user?.name ?? "",
    customer: customer ? { name: customer.name, phone: customer.phone } : undefined,
    ...extra,
  });
  const owedNow = customer ? customer.balance ?? customer.creditBalance : 0;
  const paymentNumber = (id: string) => `PAY-${id.slice(-6).toUpperCase()}`;

  /** What they owe today, and what it is made up of. */
  const balanceReceipt = () =>
    paper({
      title: "Outstanding Balance",
      statement: detail.statement ?? [{ date: null, label: "Balance brought forward", amount: owedNow }],
      balance: { outstanding: owedNow, asOf },
    });
  /** A payment as it was just taken: what was owed, paid and is left. */
  const freshReceipt = (id: string, paid: number, before: number) =>
    paper({
      title: "Payment Receipt",
      number: paymentNumber(id),
      method,
      payment: { amount: paid, previous: before },
      balance: { outstanding: Math.round((before - paid) * 100) / 100, asOf },
    });
  /** An earlier payment, printed again with today's balance. */
  const oldPaymentReceipt = (p: CustomerPayment) =>
    paper({
      title: "Payment Receipt",
      number: paymentNumber(p.id),
      dateTime: new Date(p.date).toLocaleString("en-GB"),
      cashier: p.recordedBy,
      method: p.method ?? undefined,
      payment: { amount: p.amount },
      balance: { outstanding: owedNow, asOf: asOf ?? `As of ${new Date().toLocaleString("en-GB")}.` },
    });
  const purchaseReceipt = (h: CustomerPurchase) =>
    paper({
      title: "Sales Receipt",
      number: h.reference,
      dateTime: new Date(h.date).toLocaleString("en-GB"),
      cashier: h.cashier,
      method: h.paid > 0 ? h.method ?? undefined : "On credit",
      sale: {
        lines: h.lines, subtotal: h.subtotal, discount: h.discount, tax: h.tax, total: h.total,
        received: h.paid, change: 0, onCredit: onCredit(h.total, h.paid),
      },
      balance: owedNow > 0 ? { outstanding: owedNow, asOf: asOf ?? `As of ${new Date().toLocaleString("en-GB")}.` } : undefined,
    });

  /** Printing a balance receipt keeps a copy in Documents, sent later when offline. */
  function keepCopy() {
    if (!customer || !receipt?.statement || savedCopy.current === receipt) return;
    try {
      enqueue("statement", { customerId: customer.id, partyName: customer.name });
    } catch {
      return; // storage full: it still prints
    }
    savedCopy.current = receipt;
    queueChanged();
    void flushQueue();
  }

  async function pay(value: number) {
    if (!customer || !(value > 0) || busy) return;
    const id = (pendingId.current ??= newId());
    setBusy(true);
    setMessage(null);
    try {
      // Someone added at the till isn't in the database until their sale is sent.
      if (!connected || customer.waiting) return keep(id, value);
      const res = await send<{ applied: number }>(
        "POST",
        `/api/customers/${encodeURIComponent(customer.id)}/payments`,
        { id, amount: value, method },
        10_000
      );
      pendingId.current = null;
      setAmount("");
      setMessage({
        text:
          res.applied < value
            ? `Recorded ${formatCurrency(res.applied)} — that was all ${customer.name} still owed.`
            : `Recorded ${formatCurrency(res.applied)}.`,
        receipt: freshReceipt(id, res.applied, Math.max(customer.creditBalance, res.applied)),
      });
      notify({ kind: "payment", title: "Payment received", body: `${customer.name} paid ${formatCurrency(res.applied)}`, href: "/customers" });
    } catch (e) {
      // No answer, so it may or may not have been recorded. Sent again with the
      // same id, it is stored once either way.
      if (e instanceof ServerUnreachable) return keep(id, value);
      // Refused by the server (e.g. someone else already took it): start a fresh attempt next time.
      pendingId.current = null;
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      void refresh();
      setBusy(false);
    }
  }

  /** The money has been handed over: save the payment on this device and send it later. */
  function keep(id: string, value: number) {
    if (!customer) return;
    // Nobody can be charged more than what this device knows they owe.
    const taken = Math.min(value, customer.creditBalance);
    try {
      enqueue("payment", { type: "CUSTOMER", customerId: customer.id, partyName: customer.name, method, amount: taken }, id);
    } catch {
      setMessage({ text: "This payment couldn't be saved: the browser's storage is full or blocked. Don't take the money yet.", error: true });
      return;
    }
    pendingId.current = null;
    queueChanged();
    void flushQueue();
    setAmount("");
    setMessage({
      text: `Recorded ${formatCurrency(taken)}. It's saved on this device and sent when the connection returns.`,
      receipt: freshReceipt(id, taken, customer.creditBalance),
    });
    notify({ kind: "payment", title: "Payment received", body: `${customer.name} paid ${formatCurrency(taken)}`, href: "/customers" });
  }

  return (
    <>
    <Drawer
      open={!!customer}
      onClose={onClose}
      title={customer?.name}
      subtitle={customer ? `${customer.orders} orders${customer.phone ? ` · ${customer.phone}` : ""}` : undefined}
    >
      {customer && (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            {tier && <Badge variant={tier.variant}>{tier.label}</Badge>}
            <Badge variant={customer.creditBalance > 0 ? "destructive" : "success"}>
              {customer.creditBalance > 0 ? `Owes ${formatCurrency(customer.creditBalance)}` : "Settled"}
            </Badge>
          </div>

          {!connected && (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              <CloudOff className="mt-0.5 size-4 shrink-0 text-warning" />
              Working offline. You can still take payments: they are saved on this device and sent when the connection returns.
            </p>
          )}

          {/* Take payment */}
          <div className="rounded-lg border border-border p-4">
            <div className="flex items-baseline justify-between">
              <p className="text-sm font-semibold">Outstanding</p>
              <p className={cn("text-xl font-bold tabular-nums", customer.creditBalance > 0 ? "text-destructive" : "text-success")}>
                {formatCurrency(customer.creditBalance)}
              </p>
            </div>
            {customer.creditBalance > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                <div className="relative min-w-[8rem] flex-1">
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
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  aria-label="Payment method"
                  className="h-9 rounded-lg border border-input bg-background px-2 text-sm outline-none focus:border-brand"
                >
                  {PAY_METHODS.map((m) => <option key={m}>{m}</option>)}
                </select>
                <Button variant="outline" onClick={() => pay(Number(amount || 0))} disabled={busy || !(Number(amount) > 0)}>
                  {busy && <Loader2 className="size-4 animate-spin" />} Record
                </Button>
                <Button onClick={() => pay(customer.creditBalance)} disabled={busy}>Pay full</Button>
              </div>
            )}
            {message && (
              <p className={cn("mt-2 text-xs", message.error ? "text-destructive" : "text-success")}>
                {message.text}{" "}
                {message.receipt && (
                  <button onClick={() => setReceipt(message.receipt!)} className="font-medium text-brand underline underline-offset-2">
                    Print receipt
                  </button>
                )}
              </p>
            )}
            {customer.creditBalance > 0 && (
              <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => setReceipt(balanceReceipt())}>
                <Printer className="size-4" /> Receipt for the outstanding balance
              </Button>
            )}
            {owedNow < 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                They have paid {formatCurrency(-owedNow)} in advance. It comes off what they buy on credit next.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Stat label="Total spent" value={formatCurrency(customer.totalSpent)} />
            <Stat label="Paid towards debt" value={formatCurrency(customer.collected)} />
          </div>

          <div className="space-y-2 rounded-lg border border-border p-4 text-sm">
            <p className="flex items-center gap-2 text-muted-foreground"><Phone className="size-4" /> {customer.phone || "—"}</p>
            <p className="flex items-center gap-2 text-muted-foreground"><Mail className="size-4" /> {customer.email || "—"}</p>
          </div>

          <>
              <div>
                <h3 className="mb-2 text-sm font-semibold">Payments received</h3>
                {!payments ? (
                  <History connected={connected} error={detail.error} />
                ) : payments.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">No payments recorded yet.</p>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-border">
                    <table className="w-full text-sm">
                      <tbody>
                        {payments.map((p) => (
                          <tr key={p.id} className="border-b border-border/60 last:border-0">
                            <td className="px-3 py-2">
                              <p className="text-muted-foreground">{when(p.date)}</p>
                              <p className="text-xs text-muted-foreground">{[p.method, `by ${p.recordedBy}`].filter(Boolean).join(" · ")}</p>
                              {p.waiting && <Badge variant="warning" className="mt-1">Waiting to send</Badge>}
                            </td>
                            <td className="px-3 py-2 text-right font-medium tabular-nums text-success">+{formatCurrency(p.amount)}</td>
                            <PrintCell label={`Print receipt for ${formatCurrency(p.amount)}`} onClick={() => setReceipt(oldPaymentReceipt(p))} />
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold">Purchase history</h3>
                {!purchases ? (
                  <History connected={connected} error={detail.error} />
                ) : purchases.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">No recorded purchases yet.</p>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-border">
                    <table className="w-full text-sm">
                      <tbody>
                        {purchases.map((h) => (
                          <tr key={h.id} className="border-b border-border/60 last:border-0">
                            <td className="px-3 py-2">
                              <p className="font-medium">{h.reference}</p>
                              <p className="text-xs text-muted-foreground">{when(h.date)} · {h.items} items</p>
                              {h.waiting && <Badge variant="warning" className="mt-1">Waiting to send</Badge>}
                            </td>
                            <td className="px-3 py-2 text-right font-medium tabular-nums">
                              {formatCurrency(h.total)}
                              {onCredit(h.total, h.paid ?? h.total) > 0 && (
                                <p className="text-xs font-normal text-destructive">{formatCurrency(onCredit(h.total, h.paid))} on credit</p>
                              )}
                            </td>
                            {h.lines && <PrintCell label={`Print receipt ${h.reference}`} onClick={() => setReceipt(purchaseReceipt(h))} />}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
          </>
        </div>
      )}
    </Drawer>
    {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} onPrint={keepCopy} closeLabel="Close" />}
    </>
  );
}

function PrintCell({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <td className="w-10 py-2 pr-2 text-right">
      <button onClick={onClick} aria-label={label} title={label} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
        <Printer className="size-4" />
      </button>
    </td>
  );
}

/** In place of a list that hasn't arrived. */
function History({ connected, error }: { connected: boolean; error: Error | null }) {
  if (!connected) return <p className="text-sm text-muted-foreground">Not saved on this device. It loads when the connection returns.</p>;
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading history…</p>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}
