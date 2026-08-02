"use client";

import { useMemo, useState } from "react";
import {
  Download,
  Printer,
  Banknote,
  Boxes,
  Wallet,
  Landmark,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import {
  products,
  salesByDay,
  salesByMonth,
  expenseBreakdown,
} from "@/lib/mock-data";
import { formatCurrency, formatNumber, downloadCSV, cn } from "@/lib/utils";

type ReportType = "sales" | "inventory" | "finance" | "tax";
type Period = "week" | "month" | "quarter" | "year";

const REPORTS: { value: ReportType; label: string; icon: LucideIcon }[] = [
  { value: "sales", label: "Sales", icon: Banknote },
  { value: "inventory", label: "Inventory", icon: Boxes },
  { value: "finance", label: "Finance", icon: Wallet },
  { value: "tax", label: "Tax", icon: Landmark },
];

const PERIODS: { value: Period; label: string }[] = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "quarter", label: "This quarter" },
  { value: "year", label: "This year" },
];

const TAX_RATE = 0.03;

interface Kpi {
  label: string;
  value: string;
  tone?: "brand" | "success" | "warning" | "destructive";
}

export default function ReportsPage() {
  const [report, setReport] = useState<ReportType>("sales");
  const [period, setPeriod] = useState<Period>("month");

  const view = useMemo(() => buildReport(report), [report]);

  function handleExport() {
    downloadCSV(`${report}-report-${period}`, view.headers, view.rows);
  }

  const activeMeta = REPORTS.find((r) => r.value === report)!;
  const ActiveIcon = activeMeta.icon;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground">
            Generate and export sales, inventory, finance, and tax reports.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-4" /> Print / PDF
          </Button>
          <Button size="sm" onClick={handleExport}>
            <Download className="size-4" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Tabs
          tabs={REPORTS.map((r) => ({ value: r.value, label: r.label }))}
          value={report}
          onChange={(v) => setReport(v as ReportType)}
        />
        <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/50 p-1">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              onClick={() => setPeriod(p.value)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                p.value === period
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Print header */}
      <div className="hidden print:block">
        <h2 className="text-xl font-semibold">
          Demo Shop &mdash; {activeMeta.label} report
        </h2>
        <p className="text-sm text-muted-foreground">
          {PERIODS.find((p) => p.value === period)?.label} &middot; generated{" "}
          {new Date().toLocaleDateString()}
        </p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {view.kpis.map((k) => (
          <Card key={k.label} className="p-5">
            <p className="text-sm text-muted-foreground">{k.label}</p>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                k.tone === "success" && "text-success",
                k.tone === "warning" && "text-warning",
                k.tone === "destructive" && "text-destructive",
                k.tone === "brand" && "text-brand"
              )}
            >
              {k.value}
            </p>
          </Card>
        ))}
      </div>

      {/* Detail table */}
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <ActiveIcon className="size-4 text-brand" />
            {view.title}
          </CardTitle>
          <Badge variant="muted">{formatNumber(view.rows.length)} rows</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  {view.headers.map((h, i) => (
                    <th
                      key={h}
                      className={cn("px-5 py-3 font-medium", i > 0 && "text-right")}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.rows.map((row, ri) => (
                  <tr
                    key={ri}
                    className="border-b border-border/60 last:border-0 hover:bg-muted/40"
                  >
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className={cn(
                          "px-5 py-3",
                          ci === 0 ? "font-medium" : "text-right tabular-nums text-muted-foreground"
                        )}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {view.footer && (
                <tfoot>
                  <tr className="border-t-2 border-border font-semibold">
                    {view.footer.map((cell, ci) => (
                      <td
                        key={ci}
                        className={cn("px-5 py-3", ci === 0 ? "" : "text-right tabular-nums")}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground print:hidden">
        <TrendingUp className="size-3.5" />
        Figures use sample data. Once a database is connected, swap these reads for
        date-filtered API queries.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Report builders — each returns table-ready data plus headline KPIs.
// CSV export and the on-screen table share the exact same rows.
// ---------------------------------------------------------------------------

interface ReportView {
  title: string;
  kpis: Kpi[];
  headers: string[];
  rows: (string | number)[][];
  footer?: (string | number)[];
}

function buildReport(type: ReportType): ReportView {
  if (type === "sales") {
    const totalNet = salesByDay.reduce((s, d) => s + d.net, 0);
    const totalOrders = salesByDay.reduce((s, d) => s + d.orders, 0);
    const totalDiscount = salesByDay.reduce((s, d) => s + d.discount, 0);
    const aov = totalOrders ? totalNet / totalOrders : 0;
    return {
      title: "Sales by day",
      kpis: [
        { label: "Net sales", value: formatCurrency(totalNet), tone: "brand" },
        { label: "Orders", value: formatNumber(totalOrders) },
        { label: "Avg. order value", value: formatCurrency(aov) },
        { label: "Discounts given", value: formatCurrency(totalDiscount), tone: "warning" },
      ],
      headers: ["Date", "Orders", "Gross", "Discount", "Net"],
      rows: salesByDay.map((d) => [d.date, d.orders, d.gross, d.discount, d.net]),
      footer: ["Total", totalOrders, "", totalDiscount, totalNet],
    };
  }

  if (type === "inventory") {
    const totalUnits = products.reduce((s, p) => s + p.quantity, 0);
    const stockValue = products.reduce((s, p) => s + p.costPrice * p.quantity, 0);
    const retailValue = products.reduce((s, p) => s + p.sellingPrice * p.quantity, 0);
    const lowStock = products.filter((p) => p.quantity <= p.reorderLevel).length;
    return {
      title: "Stock valuation",
      kpis: [
        { label: "Total SKUs", value: formatNumber(products.length) },
        { label: "Units in stock", value: formatNumber(totalUnits) },
        { label: "Stock value (cost)", value: formatCurrency(stockValue), tone: "brand" },
        { label: "Low / out of stock", value: formatNumber(lowStock), tone: "destructive" },
      ],
      headers: ["Product", "SKU", "Qty", "Cost value", "Retail value"],
      rows: products.map((p) => [
        p.name,
        p.sku,
        p.quantity,
        Number((p.costPrice * p.quantity).toFixed(2)),
        Number((p.sellingPrice * p.quantity).toFixed(2)),
      ]),
      footer: ["Total", "", totalUnits, Number(stockValue.toFixed(2)), Number(retailValue.toFixed(2))],
    };
  }

  if (type === "finance") {
    const revenue = salesByMonth.reduce((s, m) => s + m.net, 0);
    const expenses = expenseBreakdown.reduce((s, e) => s + e.amount, 0);
    const net = revenue - expenses;
    const margin = revenue ? (net / revenue) * 100 : 0;
    return {
      title: "Profit & loss — expenses by category",
      kpis: [
        { label: "Revenue", value: formatCurrency(revenue), tone: "success" },
        { label: "Expenses", value: formatCurrency(expenses), tone: "warning" },
        { label: "Net profit", value: formatCurrency(net), tone: net >= 0 ? "success" : "destructive" },
        { label: "Net margin", value: `${margin.toFixed(1)}%` },
      ],
      headers: ["Category", "Amount", "% of expenses"],
      rows: expenseBreakdown.map((e) => [
        e.category,
        e.amount,
        `${((e.amount / expenses) * 100).toFixed(1)}%`,
      ]),
      footer: ["Total expenses", expenses, "100%"],
    };
  }

  // tax
  const taxable = salesByMonth.reduce((s, m) => s + m.net, 0);
  const taxCollected = salesByMonth.reduce((s, m) => s + m.tax, 0);
  return {
    title: "Tax collected by month",
    kpis: [
      { label: "Taxable sales", value: formatCurrency(taxable) },
      { label: "Tax rate", value: `${(TAX_RATE * 100).toFixed(0)}%` },
      { label: "Tax collected", value: formatCurrency(taxCollected), tone: "brand" },
      { label: "Net of tax", value: formatCurrency(taxable - taxCollected) },
    ],
    headers: ["Month", "Taxable sales", "Tax collected"],
    rows: salesByMonth.map((m) => [m.month, m.net, m.tax]),
    footer: ["Total", taxable, taxCollected],
  };
}
