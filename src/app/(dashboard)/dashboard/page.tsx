"use client";

import Link from "next/link";
import {
  Banknote, TrendingUp, Wallet, PiggyBank, Boxes, AlertTriangle, Clock, Receipt, RefreshCw,
} from "lucide-react";
import { StatCard } from "@/components/dashboard/stat-card";
import { PROFIT_COLOR, SALES_COLOR, SalesChart } from "@/components/dashboard/sales-chart";
import { CategoryChart } from "@/components/dashboard/category-chart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { QueryState } from "@/components/shared/query-state";
import { useConnected } from "@/hooks/use-connected";
import { useDashboard } from "@/hooks/use-dashboard";
import { useMySales } from "@/hooks/use-my-sales";
import type { DashboardData } from "@/lib/dashboard";
import { paidHow } from "@/lib/sales";
import { useAuthStore } from "@/store/auth-store";
import { useProductsStore } from "@/store/products-store";
import { cn, formatCurrency, formatNumber, formatPastTime } from "@/lib/utils";

export default function DashboardPage() {
  const role = useAuthStore((s) => s.user?.role);
  const businessName = useAuthStore((s) => s.user?.businessName) ?? "Canada's Ventures";
  return role === "CASHIER"
    ? <CashierDashboard businessName={businessName} />
    : <FullDashboard businessName={businessName} />;
}

const plural = (n: number, word: string) => `${formatNumber(n)} ${word}${n === 1 ? "" : "s"}`;

// --- Cashier: their own takings today -------------------------------------

function CashierDashboard({ businessName }: { businessName: string }) {
  const { data, error, refetch, dataUpdatedAt, isFetching, figures } = useMySales();
  const products = useProductsStore((s) => s.products);
  const low = products.filter((p) => p.stockKnown && p.quantity <= p.reorderLevel);
  const out = low.filter((p) => p.quantity <= 0).length;
  const { sales, total, month, byMethod, cash } = figures;

  const drawer = [
    `${formatCurrency(cash.sales)} sales`,
    cash.repayments > 0 && `${formatCurrency(cash.repayments)} debt repaid`,
    cash.refunds > 0 && `less ${formatCurrency(cash.refunds)} refunds`,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Your sales at {businessName} today, {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}.
          </p>
        </div>
        {data && <ReadAt at={dataUpdatedAt} busy={isFetching} onRefresh={() => void refetch()} />}
      </div>

      {!data ? (
        <QueryState error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Your sales today" value={formatCurrency(total)} sub={`${plural(sales.length, "sale")}, tax included`} icon={Banknote} tone="brand" />
            <StatCard label="Cash to hand in today" value={formatCurrency(cash.expected)} sub={drawer.join(", ")} icon={Wallet} tone="success" />
            <StatCard label="Your sales this month" value={formatCurrency(month.amount)} sub={`${plural(month.count, "sale")}, tax included`} icon={TrendingUp} tone="success" />
            <StatCard
              label="Stock alerts"
              value={formatNumber(low.length)}
              sub={out > 0 ? `${formatNumber(out)} of them out of stock` : "At or below reorder level"}
              icon={AlertTriangle}
              tone={low.length > 0 ? "destructive" : "success"}
            />
          </div>

          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <CardTitle>Your sales today</CardTitle>
              <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                {byMethod.map((m) => (
                  <div key={m.method} className="flex gap-1.5">
                    <dt className="text-muted-foreground">{m.method}</dt>
                    <dd className="font-medium tabular-nums">{formatCurrency(m.amount)}</dd>
                  </div>
                ))}
              </dl>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full whitespace-nowrap text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-5 py-3 font-medium">Time</th>
                      <th className="px-5 py-3 font-medium">Receipt</th>
                      <th className="px-5 py-3 font-medium">Method</th>
                      <th className="px-5 py-3 text-right font-medium">Items</th>
                      <th className="px-5 py-3 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sales.map((s) => (
                      <tr key={s.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                        <td className="px-5 py-3 font-medium tabular-nums">{formatPastTime(s.at)}</td>
                        <td className="px-5 py-3 text-muted-foreground">
                          {s.reference}
                          {s.waiting && <Badge variant="warning" className="ml-2">Waiting to send</Badge>}
                        </td>
                        <td className="px-5 py-3"><Badge variant="muted">{paidHow(s.method, s.total, s.paid ?? s.total)}</Badge></td>
                        <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">{formatNumber(s.itemCount)}</td>
                        <td className="px-5 py-3 text-right font-medium tabular-nums">{formatCurrency(s.total)}</td>
                      </tr>
                    ))}
                    {sales.length === 0 && (
                      <tr><td colSpan={5} className="px-5 py-12 text-center text-muted-foreground">No sales yet today. Sales you make at the POS appear here.</td></tr>
                    )}
                  </tbody>
                  {sales.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-border font-semibold">
                        <td className="px-5 py-3" colSpan={4}>Total</td>
                        <td className="px-5 py-3 text-right tabular-nums">{formatCurrency(total)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

/** When the figures were read, and a button to read them again. */
function ReadAt({ at, busy, onRefresh }: { at: number; busy: boolean; onRefresh: () => void }) {
  const connected = useConnected();
  return (
    <p className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
      Read from the database at {formatPastTime(at)}{connected && `:${String(new Date(at).getSeconds()).padStart(2, "0")}`}
      <button
        onClick={onRefresh}
        aria-label="Refresh now"
        title="Refresh now"
        className="rounded-md border border-border p-1.5 hover:bg-muted hover:text-foreground"
      >
        <RefreshCw className={cn("size-3.5", busy && "animate-spin")} />
      </button>
    </p>
  );
}

// --- Owner, manager, accountant: the whole business ----------------------

/** Percentage change, or null when there is nothing sensible to compare with. */
const change = (now: number, before: number) => (before > 0 ? ((now - before) / before) * 100 : null);

function formatWhen(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? `Today, ${time}`
    : `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}

function FullDashboard({ businessName }: { businessName: string }) {
  const { data, error, refetch, dataUpdatedAt, isFetching } = useDashboard();
  const connected = useConnected();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Here&apos;s how {businessName} is doing today, {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}.
          </p>
        </div>
        {data && (!error || !connected) && <ReadAt at={dataUpdatedAt} busy={isFetching} onRefresh={() => void refetch()} />}
      </div>
      {data && error && connected && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm">
          These figures are from {formatPastTime(dataUpdatedAt)}. {error.message}
        </p>
      )}
      {data ? <Overview data={data} /> : <QueryState error={error} onRetry={() => void refetch()} />}
    </div>
  );
}

function Overview({ data }: { data: DashboardData }) {
  const { salesToday, salesMonth, month, allTime, stock, orders } = data;
  const since = allTime.since && new Date(allTime.since).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Sales today"
          value={formatCurrency(salesToday.amount)}
          delta={change(salesToday.amount, salesToday.previous)}
          deltaHint="vs this time yesterday"
          sub={`${plural(salesToday.count, "sale")}, tax included`}
          icon={Banknote}
          tone="brand"
        />
        <StatCard
          label="Sales this month"
          value={formatCurrency(salesMonth.amount)}
          delta={change(salesMonth.amount, salesMonth.previous)}
          deltaHint="vs same days last month"
          sub={`${plural(salesMonth.count, "sale")}, tax included`}
          icon={TrendingUp}
          tone="success"
        />
        <StatCard
          label="Expenses this month"
          value={formatCurrency(month.expenses)}
          delta={change(month.expenses, month.previousExpenses)}
          deltaHint="vs same days last month"
          invert
          sub="Including the cost of goods sold"
          icon={Wallet}
          tone="warning"
        />
        <StatCard
          label="Net profit this month"
          value={formatCurrency(month.net)}
          delta={change(month.net, month.previousNet)}
          deltaHint="vs same days last month"
          sub="Before-tax sales, less returns and expenses"
          icon={PiggyBank}
          tone={month.net < 0 ? "destructive" : "success"}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Inventory value"
          value={formatCurrency(stock.value)}
          sub={`${plural(stock.products, "product")} at cost price`}
          icon={Boxes}
          tone="brand"
        />
        <StatCard
          label="Stock alerts"
          value={formatNumber(stock.low)}
          sub={stock.out > 0 ? `${formatNumber(stock.out)} of them out of stock` : "At or below reorder level"}
          icon={AlertTriangle}
          tone={stock.low > 0 ? "destructive" : "success"}
        />
        <StatCard
          label="Pending purchase orders"
          value={formatNumber(orders.pending)}
          sub={
            orders.pending === 0
              ? "Nothing waiting to arrive"
              : `${formatCurrency(orders.value)}${orders.overdue > 0 ? `, ${formatNumber(orders.overdue)} overdue` : ""}`
          }
          icon={Clock}
          tone="warning"
        />
        <StatCard
          label="Total revenue"
          value={formatCurrency(allTime.revenue)}
          sub={since ? `Since ${since}, before tax, less returns` : "No sales recorded yet"}
          icon={Receipt}
          tone="success"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Sales &amp; net profit, last 7 days</CardTitle>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: SALES_COLOR }} /> Sales</span>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: PROFIT_COLOR }} /> Net profit</span>
            </div>
          </CardHeader>
          <CardContent><SalesChart data={data.week} /></CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sales by category this month</CardTitle>
            <p className="text-xs text-muted-foreground">Before tax, discounts and returns</p>
          </CardHeader>
          <CardContent>
            {data.categories.length > 0 ? (
              <CategoryChart data={data.categories} />
            ) : (
              <p className="py-20 text-center text-sm text-muted-foreground">No sales this month yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Recent sales</CardTitle>
          <Link href="/reports" className="text-sm font-medium text-brand hover:underline">View all</Link>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-5 py-3 font-medium">Receipt</th>
                  <th className="px-5 py-3 font-medium">Sold by</th>
                  <th className="px-5 py-3 font-medium">Method</th>
                  <th className="px-5 py-3 font-medium">Time</th>
                  <th className="px-5 py-3 text-right font-medium">Items</th>
                  <th className="px-5 py-3 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((s) => (
                  <tr key={s.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                    <td className="px-5 py-3 font-medium">
                      {s.reference}
                      {s.waiting && <Badge variant="warning" className="ml-2">Waiting to send</Badge>}
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">{s.soldBy}</td>
                    <td className="px-5 py-3"><Badge variant="muted">{s.method}</Badge></td>
                    <td className="px-5 py-3 text-muted-foreground">{formatWhen(s.at)}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">{s.itemCount}</td>
                    <td className="px-5 py-3 text-right font-medium tabular-nums">{formatCurrency(s.total)}</td>
                  </tr>
                ))}
                {data.recent.length === 0 && (
                  <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No sales yet. Completed POS sales appear here.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
