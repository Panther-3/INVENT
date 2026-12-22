"use client";

import { useMemo, useState } from "react";
import {
  Download,
  Printer,
  Banknote,
  Boxes,
  Wallet,
  Landmark,
  CalendarDays,
  type LucideIcon,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { useSalesStore, type Sale } from "@/store/sales-store";
import { useProductsStore } from "@/store/products-store";
import { useBusinessStore } from "@/store/business-store";
import { ledger } from "@/lib/mock-data";
import type { Product } from "@/types";
import { formatCurrency, formatNumber, downloadCSV, cn } from "@/lib/utils";

type ReportType = "sales" | "inventory" | "finance" | "tax";
type Preset = "today" | "week" | "month" | "quarter" | "year" | "custom";

const REPORTS: { value: ReportType; label: string; icon: LucideIcon }[] = [
  { value: "sales", label: "Sales", icon: Banknote },
  { value: "inventory", label: "Inventory", icon: Boxes },
  { value: "finance", label: "Finance", icon: Wallet },
  { value: "tax", label: "Tax", icon: Landmark },
];

const PRESETS: { value: Preset; label: string }[] = [
  { value: "today", label: "Today" },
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

interface Section {
  key: string;
  title: string;
  headers: string[];
  rows: (string | number)[][];
  footer?: (string | number)[];
  money: number[]; // column indices rendered as currency
  empty: string;
}

interface ReportData {
  kpis: Kpi[];
  sections: Section[];
  dateFiltered: boolean;
}

// --- date helpers ----------------------------------------------------------

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}
function toInputValue(d: Date) {
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function parseInput(value: string, edge: "start" | "end") {
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  return edge === "start" ? startOfDay(date) : endOfDay(date);
}

/** Resolve the active preset / custom dates into a [start, end] interval. */
function resolveRange(preset: Preset, from: string, to: string): { start: Date; end: Date; label: string } {
  const now = new Date();
  const end = endOfDay(now);

  if (preset === "custom" && from) {
    const start = parseInput(from, "start");
    const stop = to ? parseInput(to, "end") : endOfDay(parseInput(from, "start"));
    const sameDay = toInputValue(start) === toInputValue(stop);
    return {
      start,
      end: stop,
      label: sameDay
        ? start.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
        : `${start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${stop.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`,
    };
  }

  if (preset === "today") return { start: startOfDay(now), end, label: "Today" };

  if (preset === "week") {
    const dow = (now.getDay() + 6) % 7; // 0 = Monday
    const start = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow));
    return { start, end, label: "This week" };
  }
  if (preset === "month") {
    return { start: startOfDay(new Date(now.getFullYear(), now.getMonth(), 1)), end, label: "This month" };
  }
  if (preset === "quarter") {
    const q = Math.floor(now.getMonth() / 3) * 3;
    return { start: startOfDay(new Date(now.getFullYear(), q, 1)), end, label: "This quarter" };
  }
  return { start: startOfDay(new Date(now.getFullYear(), 0, 1)), end, label: "This year" };
}

// --- report builders -------------------------------------------------------

function buildSales(sales: Sale[], start: Date, end: Date): ReportData {
  const inRange = sales.filter((s) => {
    const t = new Date(s.dateTime).getTime();
    return t >= start.getTime() && t <= end.getTime();
  });

  const totalSales = inRange.reduce((a, s) => a + s.total, 0);
  const orders = inRange.length;
  const items = inRange.reduce((a, s) => a + s.itemCount, 0);
  const aov = orders ? totalSales / orders : 0;

  // Products sold across the period.
  const byProduct = new Map<string, { qty: number; rev: number }>();
  for (const s of inRange) {
    for (const l of s.lines) {
      const e = byProduct.get(l.name) ?? { qty: 0, rev: 0 };
      e.qty += l.quantity;
      e.rev += l.unitPrice * l.quantity;
      byProduct.set(l.name, e);
    }
  }
  const productRows = [...byProduct.entries()]
    .sort((a, b) => b[1].rev - a[1].rev)
    .map(([name, e]) => [name, e.qty, Number(e.rev.toFixed(2))]);
  const productRev = productRows.reduce((a, r) => a + (r[2] as number), 0);

  // Every individual sale in the period.
  const txnRows = inRange
    .slice()
    .sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime())
    .map((s) => [
      new Date(s.dateTime).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
      s.method,
      s.itemCount,
      Number(s.total.toFixed(2)),
    ]);

  return {
    dateFiltered: true,
    kpis: [
      { label: "Total sales", value: formatCurrency(totalSales), tone: "brand" },
      { label: "Transactions", value: formatNumber(orders) },
      { label: "Items sold", value: formatNumber(items) },
      { label: "Avg. sale", value: formatCurrency(aov) },
    ],
    sections: [
      {
        key: "transactions",
        title: "Sales — every transaction in the period",
        headers: ["Date / time", "Method", "Items", "Amount"],
        rows: txnRows,
        footer: ["Total", "", items, Number(totalSales.toFixed(2))],
        money: [3],
        empty: "No sales recorded in this period.",
      },
      {
        key: "products",
        title: "Products sold",
        headers: ["Product", "Qty sold", "Revenue"],
        rows: productRows,
        footer: ["Total", items, Number(productRev.toFixed(2))],
        money: [2],
        empty: "No products sold in this period.",
      },
    ],
  };
}

function buildInventory(products: Product[]): ReportData {
  const totalUnits = products.reduce((s, p) => s + p.quantity, 0);
  const stockValue = products.reduce((s, p) => s + p.costPrice * p.quantity, 0);
  const retailValue = products.reduce((s, p) => s + p.sellingPrice * p.quantity, 0);
  const lowStock = products.filter((p) => p.quantity <= p.reorderLevel).length;

  return {
    dateFiltered: false,
    kpis: [
      { label: "Total SKUs", value: formatNumber(products.length) },
      { label: "Units in stock", value: formatNumber(totalUnits) },
      { label: "Stock value (cost)", value: formatCurrency(stockValue), tone: "brand" },
      { label: "Low / out of stock", value: formatNumber(lowStock), tone: "destructive" },
    ],
    sections: [
      {
        key: "stock",
        title: "Stock valuation",
        headers: ["Product", "SKU", "Qty", "Cost value", "Retail value"],
        rows: products.map((p) => [
          p.name,
          p.sku,
          p.quantity,
          Number((p.costPrice * p.quantity).toFixed(2)),
          Number((p.sellingPrice * p.quantity).toFixed(2)),
        ]),
        footer: ["Total", "", totalUnits, Number(stockValue.toFixed(2)), Number(retailValue.toFixed(2))],
        money: [3, 4],
        empty: "No products in inventory yet.",
      },
    ],
  };
}

function buildFinance(start: Date, end: Date): ReportData {
  const entries = ledger.filter((e) => {
    const t = parseInput(e.date, "start").getTime();
    return t >= startOfDay(start).getTime() && t <= end.getTime();
  });

  const income = entries.filter((e) => e.type === "income").reduce((a, e) => a + e.amount, 0);
  const expenses = entries.filter((e) => e.type === "expense").reduce((a, e) => a + e.amount, 0);
  const net = income - expenses;
  const margin = income ? (net / income) * 100 : 0;

  const rows = entries
    .slice()
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .map((e) => [
      new Date(e.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      e.type === "income" ? "Income" : "Expense",
      e.category,
      e.description,
      e.method,
      Number((e.type === "expense" ? -e.amount : e.amount).toFixed(2)),
    ]);

  return {
    dateFiltered: true,
    kpis: [
      { label: "Revenue", value: formatCurrency(income), tone: "success" },
      { label: "Expenses", value: formatCurrency(expenses), tone: "warning" },
      { label: "Net profit", value: formatCurrency(net), tone: net >= 0 ? "success" : "destructive" },
      { label: "Net margin", value: `${margin.toFixed(1)}%` },
    ],
    sections: [
      {
        key: "ledger",
        title: "Income & expenses",
        headers: ["Date", "Type", "Category", "Description", "Method", "Amount"],
        rows,
        footer: ["Net", "", "", "", "", Number(net.toFixed(2))],
        money: [5],
        empty: "No financial activity in this period.",
      },
    ],
  };
}

function buildTax(sales: Sale[], start: Date, end: Date): ReportData {
  const inRange = sales.filter((s) => {
    const t = new Date(s.dateTime).getTime();
    return t >= start.getTime() && t <= end.getTime();
  });

  // Each POS sale total already includes tax at TAX_RATE.
  const byDay = new Map<string, { orders: number; net: number; tax: number; gross: number }>();
  for (const s of inRange) {
    const key = toInputValue(new Date(s.dateTime));
    const net = s.total / (1 + TAX_RATE);
    const tax = s.total - net;
    const e = byDay.get(key) ?? { orders: 0, net: 0, tax: 0, gross: 0 };
    e.orders += 1;
    e.net += net;
    e.tax += tax;
    e.gross += s.total;
    byDay.set(key, e);
  }

  const rows = [...byDay.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([day, e]) => [
      new Date(day).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      e.orders,
      Number(e.net.toFixed(2)),
      Number(e.tax.toFixed(2)),
      Number(e.gross.toFixed(2)),
    ]);

  const taxableNet = inRange.reduce((a, s) => a + s.total / (1 + TAX_RATE), 0);
  const taxCollected = inRange.reduce((a, s) => a + (s.total - s.total / (1 + TAX_RATE)), 0);
  const gross = inRange.reduce((a, s) => a + s.total, 0);

  return {
    dateFiltered: true,
    kpis: [
      { label: "Taxable sales", value: formatCurrency(taxableNet) },
      { label: "Tax rate", value: `${(TAX_RATE * 100).toFixed(0)}%` },
      { label: "Tax collected", value: formatCurrency(taxCollected), tone: "brand" },
      { label: "Gross (incl. tax)", value: formatCurrency(gross) },
    ],
    sections: [
      {
        key: "tax",
        title: "Tax collected by day",
        headers: ["Date", "Orders", "Taxable", "Tax collected", "Gross"],
        rows,
        footer: ["Total", inRange.length, Number(taxableNet.toFixed(2)), Number(taxCollected.toFixed(2)), Number(gross.toFixed(2))],
        money: [2, 3, 4],
        empty: "No taxable sales in this period.",
      },
    ],
  };
}

// --- cell rendering --------------------------------------------------------

function renderCell(value: string | number, isMoney: boolean) {
  if (isMoney) return formatCurrency(Number(value));
  if (typeof value === "number") return formatNumber(value);
  return value;
}

export default function ReportsPage() {
  const [report, setReport] = useState<ReportType>("sales");
  const [preset, setPreset] = useState<Preset>("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const sales = useSalesStore((s) => s.sales);
  const products = useProductsStore((s) => s.products);
  const businessName = useBusinessStore((s) => s.name) || "Canada's Ventures";

  const range = useMemo(() => resolveRange(preset, from, to), [preset, from, to]);

  const data = useMemo<ReportData>(() => {
    if (report === "sales") return buildSales(sales, range.start, range.end);
    if (report === "inventory") return buildInventory(products);
    if (report === "finance") return buildFinance(range.start, range.end);
    return buildTax(sales, range.start, range.end);
  }, [report, sales, products, range]);

  const activeMeta = REPORTS.find((r) => r.value === report)!;
  const ActiveIcon = activeMeta.icon;

  function handleExport() {
    const primary = data.sections[0];
    const suffix = data.dateFiltered ? toInputValue(range.start) : "current";
    downloadCSV(`${report}-${primary.key}-${suffix}`, primary.headers, primary.rows);
  }

  function pickDay(value: string) {
    setFrom(value);
    if (!to || to < value) setTo(value);
    setPreset("custom");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground">
            Sales, inventory, finance, and tax — filtered by day or date range.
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

      {/* Report selector */}
      <div className="print:hidden">
        <Tabs
          tabs={REPORTS.map((r) => ({ value: r.value, label: r.label }))}
          value={report}
          onChange={(v) => setReport(v as ReportType)}
        />
      </div>

      {/* Date controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-3 print:hidden lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              onClick={() => {
                setPreset(p.value);
                setFrom("");
                setTo("");
              }}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                preset === p.value
                  ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="hidden sm:inline">From</span>
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => pickDay(e.target.value)}
              className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="hidden sm:inline">To</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => {
                setTo(e.target.value);
                setPreset("custom");
              }}
              className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
            />
          </label>
          {preset === "custom" && (
            <button
              onClick={() => {
                setPreset("month");
                setFrom("");
                setTo("");
              }}
              className="rounded-md px-2 py-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Active range summary */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="muted" className="gap-1.5">
          <ActiveIcon className="size-3.5 text-brand" />
          {activeMeta.label}
        </Badge>
        {data.dateFiltered ? (
          <span className="text-muted-foreground">
            Showing <span className="font-medium text-foreground">{range.label}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">Live stock snapshot — not date-filtered</span>
        )}
      </div>

      {/* Print header */}
      <div className="hidden print:block">
        <h2 className="text-xl font-semibold">
          {businessName} &mdash; {activeMeta.label} report
        </h2>
        <p className="text-sm text-muted-foreground">
          {data.dateFiltered ? range.label : "Live stock snapshot"} &middot; generated{" "}
          {new Date().toLocaleDateString("en-GB")}
        </p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {data.kpis.map((k) => (
          <Card key={k.label} className="p-4 sm:p-5">
            <p className="text-xs text-muted-foreground sm:text-sm">{k.label}</p>
            <p
              className={cn(
                "mt-2 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl",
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

      {/* Detail tables */}
      {data.sections.map((section) => (
        <Card key={section.key} className="overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <ActiveIcon className="size-4 text-brand" />
              {section.title}
            </h3>
            <Badge variant="muted">{formatNumber(section.rows.length)} rows</Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  {section.headers.map((h, i) => (
                    <th key={h} className={cn("whitespace-nowrap px-4 py-3 font-medium sm:px-5", i > 0 && "text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {section.rows.length === 0 ? (
                  <tr>
                    <td colSpan={section.headers.length} className="px-5 py-10 text-center text-sm text-muted-foreground">
                      {section.empty}
                    </td>
                  </tr>
                ) : (
                  section.rows.map((row, ri) => (
                    <tr key={ri} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className={cn(
                            "whitespace-nowrap px-4 py-3 sm:px-5",
                            ci === 0 ? "font-medium" : "text-right tabular-nums text-muted-foreground"
                          )}
                        >
                          {renderCell(cell, section.money.includes(ci))}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
              {section.footer && section.rows.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-border font-semibold">
                    {section.footer.map((cell, ci) => (
                      <td
                        key={ci}
                        className={cn("whitespace-nowrap px-4 py-3 sm:px-5", ci === 0 ? "" : "text-right tabular-nums")}
                      >
                        {cell === "" ? "" : renderCell(cell, section.money.includes(ci))}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Card>
      ))}
    </div>
  );
}