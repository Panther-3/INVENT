"use client";

import {
  Banknote,
  TrendingUp,
  Wallet,
  PiggyBank,
  Boxes,
  AlertTriangle,
  Clock,
  Receipt,
} from "lucide-react";
import { StatCard } from "@/components/dashboard/stat-card";
import { SalesChart } from "@/components/dashboard/sales-chart";
import { CategoryChart } from "@/components/dashboard/category-chart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { stats, recentSales, categoryBreakdown } from "@/lib/mock-data";
import { formatCurrency } from "@/lib/utils";

const CATEGORY_COLORS = ["#10b981", "#3b82f6", "#f59e0b", "#a855f7", "#64748b"];

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Here&apos;s how Demo Shop is doing today.
          </p>
        </div>
        <Badge variant="muted">Showing sample data</Badge>
      </div>

      {/* Primary metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Sales today" value={formatCurrency(stats.salesToday)} delta={12.4} icon={Banknote} tone="brand" />
        <StatCard label="Monthly sales" value={formatCurrency(stats.monthlySales)} delta={8.1} icon={TrendingUp} tone="success" />
        <StatCard label="Total expenses" value={formatCurrency(stats.totalExpenses)} delta={-3.2} icon={Wallet} tone="warning" />
        <StatCard label="Net profit" value={formatCurrency(stats.netProfit)} delta={6.7} icon={PiggyBank} tone="success" />
      </div>

      {/* Secondary metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Inventory value" value={formatCurrency(stats.inventoryValue)} icon={Boxes} tone="brand" />
        <StatCard label="Stock alerts" value={String(stats.stockAlerts)} icon={AlertTriangle} tone="destructive" />
        <StatCard label="Pending orders" value={String(stats.pendingOrders)} icon={Clock} tone="warning" />
        <StatCard label="Total revenue" value={formatCurrency(stats.totalRevenue)} icon={Receipt} tone="success" />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Sales &amp; profit — this week</CardTitle>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-brand" /> Sales
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full" style={{ background: "#3b82f6" }} /> Profit
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <SalesChart />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Revenue by category</CardTitle>
          </CardHeader>
          <CardContent>
            <CategoryChart />
            <div className="mt-4 space-y-2">
              {categoryBreakdown.map((c, i) => (
                <div key={c.name} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <span className="size-2.5 rounded-full" style={{ background: CATEGORY_COLORS[i] }} />
                    {c.name}
                  </span>
                  <span className="font-medium tabular-nums">{formatCurrency(c.value)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent sales */}
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Recent sales</CardTitle>
          <button className="text-sm text-brand hover:underline">View all</button>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-5 py-3 font-medium">Reference</th>
                  <th className="px-5 py-3 font-medium">Customer</th>
                  <th className="px-5 py-3 font-medium">Method</th>
                  <th className="px-5 py-3 font-medium">Time</th>
                  <th className="px-5 py-3 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {recentSales.map((s) => (
                  <tr key={s.ref} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                    <td className="px-5 py-3 font-medium">{s.ref}</td>
                    <td className="px-5 py-3 text-muted-foreground">{s.customer}</td>
                    <td className="px-5 py-3">
                      <Badge variant="muted">{s.method}</Badge>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">{s.time}</td>
                    <td className="px-5 py-3 text-right font-medium tabular-nums">
                      {formatCurrency(s.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
