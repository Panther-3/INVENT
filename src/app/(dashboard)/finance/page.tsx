"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Download, Info, Plus, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { CashflowChart, MarginChart, type TrendPoint } from "@/components/finance/finance-charts";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { FromLink } from "@/components/shared/from-link";
import { QueryState } from "@/components/shared/query-state";
import { NoMatches, SearchInput } from "@/components/shared/search-input";
import { useConnected } from "@/hooks/use-connected";
import { usePaused, useSearch } from "@/hooks/use-search";
import { transactionText } from "@/lib/searchable";
import { useUIStore } from "@/store/ui-store";
import { UnsentNote } from "@/components/shared/unsent-note";
import { useFinance, useFinanceSearch } from "@/hooks/use-finance";
import { DEFAULT_FILTER, resolveRange, toInputValue, type DateRange } from "@/lib/date-range";
import {
  EXPENSE_CATEGORIES,
  formatPct,
  pnlLines,
  profit,
  sumFigures,
  type FinanceData,
  type PnlLine,
} from "@/lib/finance";
import { record } from "@/lib/outbox";
import { can } from "@/lib/permissions";
import { formatCurrency, formatNumber, cn, downloadCSV } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";
import { useNotificationsStore } from "@/store/notifications-store";

type Tab = "overview" | "transactions" | "pnl";

const METHODS = ["Cash", "Mobile Money", "Card", "Bank transfer"];
const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30";

export default function FinancePage() {
  const [tab, setTab] = useState<Tab>("overview");
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const range = useMemo(() => resolveRange(filter), [filter]);
  const { data, error, refetch, isPlaceholderData } = useFinance(range);
  // A search result points to a transaction on its day.
  const [target, setTarget] = useState("");
  const fromLink = useCallback((get: (key: string) => string | null) => {
    const day = get("day");
    if (day) setFilter({ preset: "custom", from: day, to: day });
    setTarget(get("q") ?? "");
    setTab("transactions");
  }, []);

  return (
    <div className="space-y-6">
      <FromLink onLink={fromLink} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Finance</h1>
          <p className="text-sm text-muted-foreground">
            Income, expenses and profit from the transactions recorded in the system.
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

      <DateRangeFilter value={filter} onChange={setFilter} />
      <p className="text-sm text-muted-foreground">
        Showing <span className="font-medium text-foreground">{range.label}</span>
      </p>
      <UnsentNote />

      {!data ? (
        <QueryState error={error} onRetry={() => void refetch()} />
      ) : (
        <div className={cn("transition-opacity", isPlaceholderData && "opacity-50")}>
          {tab === "overview" && <Overview data={data} range={range} />}
          {tab === "transactions" && <Transactions data={data} range={range} target={target} />}
          {tab === "pnl" && <ProfitAndLoss data={data} range={range} />}
        </div>
      )}
    </div>
  );
}

// --- Overview --------------------------------------------------------------

/** Chart points: one per day for up to a month, otherwise one per month. Quiet days show as zero. */
function buildTrend(data: FinanceData, range: DateRange): TrendPoint[] {
  const daily = (range.end.getTime() - range.start.getTime()) / 86_400_000 <= 31;
  const { start } = range;
  const points: TrendPoint[] = [];
  for (let i = 0; i < 400; i++) {
    const at = daily
      ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
      : new Date(start.getFullYear(), start.getMonth() + i, 1);
    if (at > range.end) break;
    const key = toInputValue(at).slice(0, daily ? 10 : 7);
    const p = profit(sumFigures(data.days.filter((d) => d.day.startsWith(key))));
    points.push({
      label: at.toLocaleDateString("en-GB", daily ? { day: "numeric", month: "short" } : { month: "short", year: "2-digit" }),
      revenue: p.revenue,
      expenses: p.expenses,
      net: p.net,
      margin: p.netMargin,
    });
  }
  return points;
}

function Overview({ data, range }: { data: FinanceData; range: DateRange }) {
  const now = profit(data.current);
  const before = profit(data.previous);
  const trend = useMemo(() => buildTrend(data, range), [data, range]);
  const versus = data.previousDays === 1 ? "vs the day before" : `vs previous ${data.previousDays} days`;
  const change = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : null);

  const costs = [
    { category: "Cost of goods sold", amount: data.current.cogs },
    ...data.expensesByCategory,
  ].filter((e) => e.amount > 0);
  const maxCost = Math.max(...costs.map((e) => e.amount), 1);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Revenue" value={formatCurrency(now.revenue)} delta={change(now.revenue, before.revenue)} versus={versus} />
        <KpiCard label="Expenses" value={formatCurrency(now.expenses)} delta={change(now.expenses, before.expenses)} versus={versus} invert />
        <KpiCard
          label="Net profit"
          value={formatCurrency(now.net)}
          delta={change(now.net, before.net)}
          versus={versus}
          tone={now.net < 0 ? "destructive" : "success"}
        />
        <KpiCard label="Net margin" value={formatPct(now.netMargin)} sub={`Gross margin ${formatPct(now.grossMargin)}`} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Revenue vs expenses</CardTitle>
          </CardHeader>
          <CardContent>
            <CashflowChart data={trend} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Net profit margin</CardTitle>
          </CardHeader>
          <CardContent>
            {trend.some((t) => t.margin !== null) ? (
              <MarginChart data={trend} />
            ) : (
              <p className="py-20 text-center text-sm text-muted-foreground">No sales in this period.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Expenses by category</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {costs.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">No expenses in this period.</p>
          )}
          {costs.map((e) => (
            <div key={e.category}>
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{e.category}</span>
                <span className="font-medium tabular-nums">{formatCurrency(e.amount)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-brand/70" style={{ width: `${(e.amount / maxCost) * 100}%` }} />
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
  versus,
  sub,
  tone,
  invert,
}: {
  label: string;
  value: string;
  delta?: number | null; // null: nothing earlier to compare with
  versus?: string;
  sub?: string;
  tone?: "success" | "destructive";
  invert?: boolean;
}) {
  // For expenses, a rise is "bad", so invert the color logic.
  const up = (delta ?? 0) >= 0;
  const good = invert ? !up : up;
  return (
    <Card className="p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
          tone === "success" && "text-success",
          tone === "destructive" && "text-destructive"
        )}
      >
        {value}
      </p>
      {delta != null ? (
        <p className={cn("mt-1 flex items-center gap-0.5 text-xs font-medium", good ? "text-success" : "text-destructive")}>
          {up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
          {Math.abs(delta).toFixed(1)}% {versus}
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">{sub ?? "Nothing earlier to compare"}</p>
      )}
    </Card>
  );
}

// --- Transactions ----------------------------------------------------------

function Transactions({ data, range, target }: { data: FinanceData; range: DateRange; target: string }) {
  const [filter, setFilter] = useState<"all" | "income" | "expense">("all");
  const [adding, setAdding] = useState(false);
  const notify = useNotificationsStore((s) => s.add);
  const canRecord = useAuthStore((s) => can(s.user?.role, "finance:manage"));
  const [draft, setDraft] = useState({
    description: "",
    category: EXPENSE_CATEGORIES[0] as string,
    amount: "",
    method: METHODS[0],
  });

  const [query, setQuery] = useState(target);
  useEffect(() => setQuery(target), [target]);
  const searchAll = useUIStore((s) => s.openSearch);
  const connected = useConnected();
  const truncated = data.transactionCount > data.transactions.length;
  // A long period lists only its newest transactions; the server searches the rest.
  const paused = usePaused(query.trim());
  const rest = useFinanceSearch(range, paused, truncated && connected);
  const searchable = useMemo(() => {
    if (!truncated || !query.trim() || !rest.data) return data.transactions;
    const known = new Set(data.transactions.map((t) => t.id));
    return [...data.transactions, ...rest.data.filter((t) => !known.has(t.id))];
  }, [truncated, query, rest.data, data.transactions]);
  const { items: matching } = useSearch(searchable, query, transactionText, { near: false });
  const filtered = useMemo(() => (filter === "all" ? matching : matching.filter((e) => e.type === filter)), [matching, filter]);
  const sumOf = (type: "income" | "expense") => filtered.filter((e) => e.type === type).reduce((a, e) => a + e.amount, 0);

  function addExpense() {
    const amount = Number(draft.amount);
    if (!draft.description.trim() || !amount || amount <= 0) return;
    void record("expense", {
      category: draft.category,
      description: draft.description.trim(),
      method: draft.method,
      amount,
    });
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
      `transactions-${toInputValue(range.start)}-to-${toInputValue(range.end)}`,
      ["Date", "Type", "Category", "Description", "Method", "Amount"],
      filtered.map((e) => [formatWhen(e.at), e.type, e.category, e.description, e.method ?? "", e.amount])
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Money in</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-success">{formatCurrency(data.moneyIn)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Money out</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-destructive">{formatCurrency(data.moneyOut)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Net cash</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">{formatCurrency(data.moneyIn - data.moneyOut)}</p>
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
            {canRecord && (
              <Button size="sm" onClick={() => setAdding((a) => !a)}>
                {adding ? <X className="size-4" /> : <Plus className="size-4" />}
                {adding ? "Cancel" : "Add expense"}
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <SearchInput value={query} onChange={setQuery} placeholder="Search description, category, method, amount…" className="min-w-[200px] max-w-sm flex-1" />
          {query.trim() && (
            <span className="ml-auto text-xs text-muted-foreground">
              {formatNumber(filtered.length)} found · in {formatCurrency(sumOf("income"))} · out {formatCurrency(sumOf("expense"))}
            </span>
          )}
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
                  <td className="whitespace-nowrap px-5 py-3 text-muted-foreground">{formatWhen(e.at)}</td>
                  <td className="px-5 py-3">
                    <span className="flex items-center gap-2">
                      <span className={cn("size-1.5 rounded-full", e.type === "income" ? "bg-success" : "bg-destructive")} />
                      {e.description}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <Badge variant="muted">{e.category}</Badge>
                  </td>
                  <td className="px-5 py-3 text-muted-foreground">{e.method ?? "—"}</td>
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
                    {query.trim() ? (
                      <NoMatches
                        query={query}
                        what={`${filter === "all" ? "" : `${filter} `}transactions in this period`}
                        onClear={() => setQuery("")}
                        onSearchAll={() => searchAll(query.trim())}
                      />
                    ) : (
                      `No ${filter === "all" ? "" : `${filter} `}transactions in this period.`
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {truncated && (
          <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
            {query.trim() && connected
              ? `Searched all ${formatNumber(data.transactionCount)} transactions in this period.`
              : `Listing the newest ${formatNumber(data.transactions.length)} of ${formatNumber(data.transactionCount)} transactions. The totals above include all of them; search, or choose a shorter period, to see the rest.`}
          </p>
        )}
      </Card>
    </div>
  );
}

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

// --- Profit & Loss ---------------------------------------------------------

function ProfitAndLoss({ data, range }: { data: FinanceData; range: DateRange }) {
  const lines = pnlLines(data);
  const firstCategory = lines.findIndex((l) => l.kind === "category");

  function exportCsv() {
    downloadCSV(
      `profit-and-loss-${toInputValue(range.start)}-to-${toInputValue(range.end)}`,
      ["Line", "Amount"],
      lines.map((l) => [l.label, Number(l.value.toFixed(2))])
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Profit &amp; loss statement</CardTitle>
            <Badge variant="muted">{range.label}</Badge>
          </div>
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="size-4" /> Export
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <dl className="divide-y divide-border">
            {lines.map((l, i) => (
              <div key={l.label}>
                {i === firstCategory && (
                  <p className="px-5 pt-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Operating expenses
                  </p>
                )}
                <Row line={l} />
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      {(data.current.tax > 0 || data.stockPurchases > 0) && (
        <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-4 text-sm">
          <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="space-y-1 text-muted-foreground">
            <p className="font-medium text-foreground">Not counted in profit</p>
            {data.current.tax > 0 && (
              <p>{formatCurrency(data.current.tax)} sales tax collected. It is owed to the tax authority, not income.</p>
            )}
            {data.stockPurchases > 0 && (
              <p>
                {formatCurrency(data.stockPurchases)} spent on stock (restocking and supplier payments). It becomes a
                cost when the goods are sold.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ line }: { line: PnlLine }) {
  const { label, value, kind, note } = line;
  const strong = kind === "subtotal" || kind === "total";
  const muted = kind === "deduction" || kind === "category";
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 px-5 py-3",
        kind === "total" && "bg-brand/5",
        strong && "font-semibold"
      )}
    >
      <dt className={cn("flex flex-wrap items-center gap-x-2", kind === "category" && "pl-4", muted && "text-muted-foreground")}>
        {label}
        {note && <span className="text-xs font-normal text-muted-foreground">({note})</span>}
      </dt>
      <dd
        className={cn(
          "whitespace-nowrap tabular-nums",
          muted && "text-muted-foreground",
          kind === "total" && "text-lg",
          kind === "total" && (value < 0 ? "text-destructive" : "text-brand")
        )}
      >
        {value < -0.004 ? "−" : ""}
        {formatCurrency(Math.abs(value))}
      </dd>
    </div>
  );
}
