"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Plus,
  Download,
  Info,
  TrendingUp,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { CashflowChart, MarginChart } from "@/components/finance/finance-charts";
import {
  financialMonthly,
  expenseBreakdown,
  monthlyPnl,
  ledger as seedLedger,
  type LedgerEntry,
} from "@/lib/mock-data";
import { formatCurrency, cn, downloadCSV } from "@/lib/utils";
import { useNotificationsStore } from "@/store/notifications-store";

type Tab = "overview" | "transactions" | "pnl";

const EXPENSE_CATEGORIES = [
  "Restocking",
  "Rent & utilities",
  "Salaries & wages",
  "Transport & logistics",
  "Marketing",
  "Miscellaneous",
];
const METHODS = ["Cash", "Mobile Money", "Card", "Bank transfer"];
const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30";

export default function FinancePage() {
  const [tab, setTab] = useState<Tab>("overview");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Finance</h1>
          <p className="text-sm text-muted-foreground">
            Track income and expenses, monitor cash flow, and review your P&amp;L.
          </p>
        </div>
        <Tabs
          tabs={[
            { value: "overview", label: "Overview" },
            { value: "transactions", label: "Transactions" },
            { value: "pnl", label: "Profit & Loss" },
          ]}
          value={tab}
          onChange={(v) => setTab(v as Tab)}
        />
      </div>

      {tab === "overview" && <Overview />}
      {tab === "transactions" && <Transactions />}
      {tab === "pnl" && <ProfitAndLoss />}
    </div>
  );
}

// --- Overview --------------------------------------------------------------

function Overview() {
  const current = financialMonthly[financialMonthly.length - 1];
  const prev = financialMonthly[financialMonthly.length - 2];

  const pct = (now: number, before: number) =>
    before ? Number((((now - before) / before) * 100).toFixed(1)) : 0;

  const margin = (current.net / current.revenue) * 100;
  const ytdNet = financialMonthly.reduce((s, m) => s + m.net, 0);

  // Naive forecast: extend the average month-over-month change in net profit.
  const deltas = financialMonthly.slice(1).map((m, i) => m.net - financialMonthly[i].net);
  const avgDelta = deltas.reduce((s, d) => s + d, 0) / deltas.length;
  const forecastNet = Math.round(current.net + avgDelta);

  const maxExpense = Math.max(...expenseBreakdown.map((e) => e.amount));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Revenue (Jun)" value={formatCurrency(current.revenue)} delta={pct(current.revenue, prev.revenue)} />
        <KpiCard label="Expenses (Jun)" value={formatCurrency(current.expenses)} delta={pct(current.expenses, prev.expenses)} invert />
        <KpiCard label="Net profit (Jun)" value={formatCurrency(current.net)} delta={pct(current.net, prev.net)} tone="success" />
        <KpiCard label="Net margin" value={`${margin.toFixed(1)}%`} sub={`YTD net ${formatCurrency(ytdNet)}`} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Cash flow — revenue vs expenses</CardTitle>
          </CardHeader>
          <CardContent>
            <CashflowChart />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Profit margin</CardTitle>
          </CardHeader>
          <CardContent>
            <MarginChart />
            <div className="mt-3 rounded-lg border border-dashed border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Projected net — next month (naive trend)</p>
              <p className="mt-0.5 text-xl font-semibold tabular-nums text-brand">
                {formatCurrency(forecastNet)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Simple extrapolation of recent change. Replace with a real forecast model later.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Expenses by category — year to date</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {expenseBreakdown.map((e) => (
            <div key={e.category}>
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{e.category}</span>
                <span className="font-medium tabular-nums">{formatCurrency(e.amount)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-brand/70"
                  style={{ width: `${(e.amount / maxExpense) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function KpiCard({
  label,
  value,
  delta,
  sub,
  tone,
  invert,
}: {
  label: string;
  value: string;
  delta?: number;
  sub?: string;
  tone?: "success";
  invert?: boolean;
}) {
  // For expenses, a rise is "bad" — invert the color logic.
  const up = (delta ?? 0) >= 0;
  const good = invert ? !up : up;
  return (
    <Card className="p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn("mt-2 text-2xl font-semibold tracking-tight tabular-nums", tone === "success" && "text-success")}>
        {value}
      </p>
      {delta !== undefined ? (
        <p className={cn("mt-1 flex items-center gap-0.5 text-xs font-medium", good ? "text-success" : "text-destructive")}>
          {up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
          {Math.abs(delta)}% vs last month
        </p>
      ) : (
        sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
      )}
    </Card>
  );
}

// --- Transactions ----------------------------------------------------------

function Transactions() {
  const [entries, setEntries] = useState<LedgerEntry[]>(seedLedger);
  const [filter, setFilter] = useState<"all" | "income" | "expense">("all");
  const [adding, setAdding] = useState(false);
  const notify = useNotificationsStore((s) => s.add);
  const [draft, setDraft] = useState({
    description: "",
    category: EXPENSE_CATEGORIES[0],
    amount: "",
    method: METHODS[0],
  });

  const filtered = useMemo(
    () => (filter === "all" ? entries : entries.filter((e) => e.type === filter)),
    [entries, filter]
  );

  const income = entries.filter((e) => e.type === "income").reduce((s, e) => s + e.amount, 0);
  const expense = entries.filter((e) => e.type === "expense").reduce((s, e) => s + e.amount, 0);

  function addExpense() {
    const amount = Number(draft.amount);
    if (!draft.description.trim() || !amount || amount <= 0) return;
    setEntries((prev) => [
      {
        id: `t${Date.now()}`,
        date: new Date().toISOString().slice(0, 10),
        type: "expense",
        category: draft.category,
        description: draft.description.trim(),
        method: draft.method,
        amount,
      },
      ...prev,
    ]);
    notify({
      kind: "expense",
      title: "Expense added",
      body: `${draft.category} · ${formatCurrency(amount)} — ${draft.description.trim()}`,
      href: "/finance",
    });
    setDraft({ description: "", category: EXPENSE_CATEGORIES[0], amount: "", method: METHODS[0] });
    setAdding(false);
  }

  function exportCsv() {
    downloadCSV(
      "transactions",
      ["Date", "Type", "Category", "Description", "Method", "Amount"],
      filtered.map((e) => [e.date, e.type, e.category, e.description, e.method, e.amount])
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Money in</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-success">{formatCurrency(income)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Money out</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-destructive">{formatCurrency(expense)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Net</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">{formatCurrency(income - expense)}</p>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/50 p-1">
            {(["all", "income", "expense"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium capitalize transition-colors",
                  f === filter ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {f}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="size-4" /> Export
            </Button>
            <Button size="sm" onClick={() => setAdding((a) => !a)}>
              {adding ? <X className="size-4" /> : <Plus className="size-4" />}
              {adding ? "Cancel" : "Add expense"}
            </Button>
          </div>
        </div>

        {adding && (
          <div className="grid gap-3 border-b border-border bg-muted/20 p-4 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
            <Input
              placeholder="Description"
              value={draft.description}
              onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
            />
            <select
              value={draft.category}
              onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}
              className={selectClass}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={draft.method}
              onChange={(e) => setDraft((d) => ({ ...d, method: e.target.value }))}
              className={selectClass}
            >
              {METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <Input
              type="number"
              min={0}
              step="0.01"
              placeholder="Amount"
              value={draft.amount}
              onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
            />
            <Button onClick={addExpense}>Add</Button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 font-medium">Date</th>
                <th className="px-5 py-3 font-medium">Description</th>
                <th className="px-5 py-3 font-medium">Category</th>
                <th className="px-5 py-3 font-medium">Method</th>
                <th className="px-5 py-3 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                  <td className="px-5 py-3 text-muted-foreground">{e.date}</td>
                  <td className="px-5 py-3">
                    <span className="flex items-center gap-2">
                      <span className={cn("size-1.5 rounded-full", e.type === "income" ? "bg-success" : "bg-destructive")} />
                      {e.description}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <Badge variant="muted">{e.category}</Badge>
                  </td>
                  <td className="px-5 py-3 text-muted-foreground">{e.method}</td>
                  <td
                    className={cn(
                      "px-5 py-3 text-right font-medium tabular-nums",
                      e.type === "income" ? "text-success" : "text-destructive"
                    )}
                  >
                    {e.type === "income" ? "+" : "−"}
                    {formatCurrency(e.amount)}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-muted-foreground">
                    No {filter} transactions yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// --- Profit & Loss ---------------------------------------------------------

function ProfitAndLoss() {
  const p = monthlyPnl;
  const netRevenue = p.grossSales - p.discounts;
  const grossProfit = netRevenue - p.cogs;
  const opexTotal = p.operatingExpenses.reduce((s, e) => s + e.amount, 0);
  const operatingProfit = grossProfit - opexTotal;
  const netProfit = operatingProfit - p.tax;
  const grossMargin = (grossProfit / netRevenue) * 100;
  const netMargin = (netProfit / netRevenue) * 100;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Profit &amp; loss statement</CardTitle>
          <Badge variant="muted">{p.period}</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <dl className="divide-y divide-border">
            <Row label="Gross sales" value={p.grossSales} />
            <Row label="Less: discounts & returns" value={-p.discounts} muted />
            <Row label="Net revenue" value={netRevenue} strong />
            <Row label="Less: cost of goods sold" value={-p.cogs} muted />
            <Row label="Gross profit" value={grossProfit} strong accent={`${grossMargin.toFixed(1)}% margin`} />

            <div className="px-5 pt-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Operating expenses
            </div>
            {p.operatingExpenses.map((e) => (
              <Row key={e.category} label={e.category} value={-e.amount} muted indent />
            ))}
            <Row label="Total operating expenses" value={-opexTotal} />
            <Row label="Operating profit" value={operatingProfit} strong />
            <Row label="Less: tax" value={-p.tax} muted />
            <Row label="Net profit" value={netProfit} strong accent={`${netMargin.toFixed(1)}% margin`} highlight />
          </dl>
        </CardContent>
      </Card>

      <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/5 p-4">
        <Info className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="text-sm">
          <p className="font-medium">Balance Sheet is intentionally not auto-generated</p>
          <p className="mt-1 text-muted-foreground">
            This P&amp;L sums transactions, which is fine for income statements. A correct Balance
            Sheet and Cash Flow Statement require <strong>double-entry bookkeeping</strong> — every
            transaction posting to two accounts so assets, liabilities, and equity always balance.
            Build that ledger model before shipping financial statements you&apos;d file or share with
            a bank.
          </p>
        </div>
      </div>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <TrendingUp className="size-3.5" />
        Figures use sample data and reconcile automatically — edit values in{" "}
        <code className="rounded bg-muted px-1 py-0.5">mock-data.ts</code> to see subtotals update.
      </p>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  muted,
  indent,
  accent,
  highlight,
}: {
  label: string;
  value: number;
  strong?: boolean;
  muted?: boolean;
  indent?: boolean;
  accent?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between px-5 py-3",
        highlight && "bg-brand/5",
        strong && "font-semibold"
      )}
    >
      <dt className={cn("flex items-center gap-2", indent && "pl-4", muted && !strong && "text-muted-foreground")}>
        {label}
        {accent && <span className="text-xs font-normal text-muted-foreground">({accent})</span>}
      </dt>
      <dd
        className={cn(
          "tabular-nums",
          highlight && "text-lg text-brand",
          value < 0 && !strong && "text-muted-foreground"
        )}
      >
        {value < 0 ? "−" : ""}
        {formatCurrency(Math.abs(value))}
      </dd>
    </div>
  );
}