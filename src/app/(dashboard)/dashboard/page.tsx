"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  Banknote, TrendingUp, Wallet, PiggyBank, Boxes, AlertTriangle, Clock, Receipt,
} from "lucide-react";
import { StatCard } from "@/components/dashboard/stat-card";
import { PROFIT_COLOR, SALES_COLOR, SalesChart } from "@/components/dashboard/sales-chart";
import { CategoryChart } from "@/components/dashboard/category-chart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { QueryState } from "@/components/shared/query-state";
import { useDashboard } from "@/hooks/use-dashboard";
import type { DashboardData } from "@/lib/dashboard";
import { stats } from "@/lib/mock-data";
import { useAuthStore } from "@/store/auth-store";
import { useSalesStore } from "@/store/sales-store";
import { useProductsStore } from "@/store/products-store";
import { formatCurrency, formatNumber } from "@/lib/utils";

export default function DashboardPage() {
  const role = useAuthStore((s) => s.user?.role);
  const businessName = useAuthStore((s) => s.user?.businessName) ?? "Canada's Ventures";
  return role === "CASHIER"
    ? <CashierDashboard businessName={businessName} />
    : <FullDashboard businessName={businessName} />;
}

// --- Cashier: focused on today -------------------------------------------

function CashierDashboard({ businessName }: { businessName: string }) {
  const sales = useSalesStore((s) => s.sales);
  const products = useProductsStore((s) => s.products);

  const { todays, salesToday, monthlySales, stockAlerts } = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);
    const todays = sales
      .filter((s) => s.dateTime.slice(0, 10) === today)
      .sort((a, b) => b.dateTime.localeCompare(a.dateTime));
    return {
      todays,
      salesToday: todays.reduce((s, x) => s + x.total, 0),
      monthlySales: sales.filter((s) => s.dateTime.slice(0, 7) === month).reduce((s, x) => s + x.total, 0),
      stockAlerts: products.filter((p) => p.stockKnown && p.quantity <= p.reorderLevel).length,
    };
  }, [sales, products]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          {businessName} — {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Sales today" value={formatCurrency(salesToday)} icon={Banknote} tone="brand" />
        <StatCard label="Monthly sales" value={formatCurrency(monthlySales)} icon={TrendingUp} tone="success" />
        <StatCard label="Stock alerts" value={String(stockAlerts)} icon={AlertTriangle} tone="destructive" />
        <StatCard label="Pending orders" value={String(stats.pendingOrders)} icon={Clock} tone="warning" />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Today&apos;s transactions</CardTitle>
          <Badge variant="muted">{todays.length} sale{todays.length !== 1 ? "s" : ""}</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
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
                {todays.map((s) => (
                  <tr key={s.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                    <td className="px-5 py-3 font-medium">{new Date(s.dateTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground">{s.id}</td>
                    <td className="px-5 py-3"><Badge variant="muted">{s.method}</Badge></td>
                    <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">{s.lines.length}</td>
                    <td className="px-5 py-3 text-right font-medium tabular-nums">{formatCurrency(s.total)}</td>
                  </tr>
                ))}
                {todays.length === 0 && (
                  <tr><td colSpan={5} className="px-5 py-12 text-center text-muted-foreground">No sales yet today. Completed POS sales appear here.</td></tr>
                )}
              </tbody>
              {todays.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-border font-semibold">
                    <td className="px-5 py-3" colSpan={4}>Total</td>
                    <td className="px-5 py-3 text-right tabular-nums">{formatCurrency(salesToday)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// --- Owner, manager, accountant: the whole business ----------------------

/** Percentage change, or null when there is nothing sensible to compare with. */
const change = (now: number, before: number) => (before > 0 ? ((now - before) / before) * 100 : null);

const plural = (n: number, word: string) => `${formatNumber(n)} ${word}${n === 1 ? "" : "s"}`;

function formatWhen(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? `Today, ${time}`
    : `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}

function FullDashboard({ businessName }: { businessName: string }) {
  const { data, error, refetch, dataUpdatedAt } = useDashboard();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Here&apos;s how {businessName} is doing today, {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}.
        </p>
      </div>
      {data && error && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm">
          These figures are from {new Date(dataUpdatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. {error.message}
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
                    <td className="px-5 py-3 font-medium">{s.reference}</td>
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
