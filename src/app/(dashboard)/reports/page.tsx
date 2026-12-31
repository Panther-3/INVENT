"use client";

import { useMemo, useState } from "react";
import {
  Download,
  Printer,
  Banknote,
  Boxes,
  Wallet,
  Landmark,
  type LucideIcon,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { QueryState } from "@/components/shared/query-state";
import { NoMatches, SearchInput } from "@/components/shared/search-input";
import { dateWords, search, type Searchable } from "@/lib/search";
import { useUIStore } from "@/store/ui-store";
import { UnsentNote } from "@/components/shared/unsent-note";
import { useFinance, useSales, type DbSale } from "@/hooks/use-finance";
import { DEFAULT_FILTER, parseDay, resolveRange, toInputValue } from "@/lib/date-range";
import { onCredit, paidHow } from "@/lib/sales";
import { formatPct, pnlLines, profit, type FinanceData } from "@/lib/finance";
import { useProductsStore } from "@/store/products-store";
import { useBusinessStore } from "@/store/business-store";
import type { Product } from "@/types";
import { formatCurrency, formatNumber, downloadCSV, cn } from "@/lib/utils";

type ReportType = "sales" | "inventory" | "finance" | "tax";

const REPORTS: { value: ReportType; label: string; icon: LucideIcon }[] = [
  { value: "sales", label: "Sales", icon: Banknote },
  { value: "inventory", label: "Inventory", icon: Boxes },
  { value: "finance", label: "Finance", icon: Wallet },
  { value: "tax", label: "Tax", icon: Landmark },
];

const SEARCH_HINT: Record<ReportType, string> = {
  sales: "Search receipt, customer, product, amount…",
  inventory: "Search product, code, brand, category…",
  finance: "Search description, category, amount…",
  tax: "Search a date, like 28 Dec…",
};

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
  /** More to search each row by than its cells show. */
  words?: string[];
  /** Not a list of records, so searching leaves it whole. */
  whole?: boolean;
}

interface SearchRow {
  row: (string | number)[];
  words: string;
  money: number[];
}
const rowText = ({ row, words, money }: SearchRow): Searchable => ({
  names: [...row.filter((c, i): c is string => typeof c === "string" && !money.includes(i)), words],
  amounts: row.filter((c, i): c is number => typeof c === "number" && money.includes(i)),
});

const searchRows = new WeakMap<Section, SearchRow[]>();

/** Only the rows that match, with a total of just those. */
function matchingRows(section: Section, query: string): Section {
  if (section.whole || !query.trim()) return section;
  // Kept with the section, so typing another letter doesn't prepare a year of sales again.
  let rows = searchRows.get(section);
  if (!rows) {
    rows = section.rows.map((row, i) => ({ row, words: section.words?.[i] ?? "", money: section.money }));
    searchRows.set(section, rows);
  }
  const found = search(rows, query, rowText, { near: false }).items.map((r) => r.row);
  const footer = section.footer?.map((cell, i) =>
    i === 0 ? "Total of these" : typeof cell === "number" ? Number(found.reduce((a, r) => a + Number(r[i] || 0), 0).toFixed(2)) : cell
  );
  return { ...section, rows: found, footer };
}

interface ReportData {
  kpis: Kpi[];
  sections: Section[];
}

// --- report builders -------------------------------------------------------

function buildSales(inRange: DbSale[]): ReportData {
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
  const newest = inRange.slice().sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
  const txnRows = newest.map((s) => [
      new Date(s.dateTime).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
      s.reference,
      paidHow(s.method, s.total, s.paid ?? s.total),
      s.customer ?? "—",
      s.itemCount,
      Number(s.total.toFixed(2)),
      onCredit(s.total, s.paid ?? s.total),
    ]);
  const creditSales = inRange.reduce((a, s) => a + onCredit(s.total, s.paid ?? s.total), 0);

  return {
    kpis: [
      { label: "Total sales (incl. tax)", value: formatCurrency(totalSales), tone: "brand" },
      { label: "Transactions", value: formatNumber(orders) },
      { label: "Items sold", value: formatNumber(items) },
      { label: "Avg. sale", value: formatCurrency(aov) },
    ],
    sections: [
      {
        key: "transactions",
        title: "Sales — every transaction in the period",
        headers: ["Date / time", "Receipt", "Method", "Customer", "Items", "Amount (incl. tax)", "Sold on credit"],
        rows: txnRows,
        footer: ["Total", "", "", "", items, Number(totalSales.toFixed(2)), Number(creditSales.toFixed(2))],
        money: [5, 6],
        words: newest.map((s) => [dateWords(s.dateTime), s.cashier, ...s.lines.map((l) => l.name)].join(" ")),
        empty: "No sales recorded in this period.",
      },
      {
        key: "products",
        title: "Products sold",
        headers: ["Product", "Qty sold", "Revenue (before tax)"],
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
        words: products.map((p) => [p.barcode, p.brand, p.category, p.subCategory, p.specifications].join(" ")),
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

function buildFinance(data: FinanceData): ReportData {
  const p = profit(data.current);
  return {
    kpis: [
      { label: "Revenue", value: formatCurrency(p.revenue), tone: "success" },
      { label: "Expenses", value: formatCurrency(p.expenses), tone: "warning" },
      { label: "Net profit", value: formatCurrency(p.net), tone: p.net >= 0 ? "success" : "destructive" },
      { label: "Net margin", value: formatPct(p.netMargin) },
    ],
    sections: [
      {
        key: "profit-and-loss",
        title: "Profit & loss",
        headers: ["Line", "Amount"],
        whole: true,
        rows: pnlLines(data).map((l) => [l.label, Number(l.value.toFixed(2))]),
        money: [1],
        empty: "",
      },
      {
        key: "transactions",
        title:
          data.transactionCount > data.transactions.length
            ? `Money in and out (newest ${data.transactions.length} of ${data.transactionCount})`
            : "Money in and out",
        headers: ["Date", "Category", "Description", "Method", "Amount"],
        words: data.transactions.map((t) => dateWords(t.at)),
        rows: data.transactions.map((t) => [
          new Date(t.at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
          t.category,
          t.description,
          t.method ?? "—",
          t.type === "expense" ? -t.amount : t.amount,
        ]),
        footer: ["Net cash", "", "", "", Number((data.moneyIn - data.moneyOut).toFixed(2))],
        money: [4],
        empty: "No money in or out in this period.",
      },
    ],
  };
}

function buildTax(inRange: DbSale[]): ReportData {
  const byDay = new Map<string, { orders: number; net: number; tax: number; gross: number }>();
  for (const s of inRange) {
    const key = toInputValue(new Date(s.dateTime));
    const net = s.subtotal - s.discount;
    const tax = s.tax;
    const e = byDay.get(key) ?? { orders: 0, net: 0, tax: 0, gross: 0 };
    e.orders += 1;
    e.net += net;
    e.tax += tax;
    e.gross += s.total;
    byDay.set(key, e);
  }

  const days = [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const rows = days.map(([day, e]) => [
      parseDay(day).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      e.orders,
      Number(e.net.toFixed(2)),
      Number(e.tax.toFixed(2)),
      Number(e.gross.toFixed(2)),
    ]);

  const taxableNet = inRange.reduce((a, s) => a + s.subtotal - s.discount, 0);
  const taxCollected = inRange.reduce((a, s) => a + s.tax, 0);
  const gross = inRange.reduce((a, s) => a + s.total, 0);

  return {
    kpis: [
      { label: "Taxable sales", value: formatCurrency(taxableNet) },
      { label: "Tax rate", value: taxableNet > 0 ? `${((taxCollected / taxableNet) * 100).toFixed(1)}%` : "—" },
      { label: "Tax collected", value: formatCurrency(taxCollected), tone: "brand" },
      { label: "Gross (incl. tax)", value: formatCurrency(gross) },
    ],
    sections: [
      {
        key: "tax",
        title: "Tax collected by day",
        headers: ["Date", "Orders", "Taxable", "Tax collected", "Gross"],
        rows,
        words: days.map(([day]) => dateWords(day)),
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
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const range = useMemo(() => resolveRange(filter), [filter]);

  const products = useProductsStore((s) => s.products);
  const businessName = useBusinessStore((s) => s.name) || "Canada's Ventures";

  // Only the open report's figures are fetched.
  const needsSales = report === "sales" || report === "tax";
  const salesQuery = useSales(range, needsSales);
  const financeQuery = useFinance(range, report === "finance");
  const query = needsSales ? salesQuery : financeQuery;

  const data = useMemo<ReportData | null>(() => {
    if (report === "inventory") return buildInventory(products);
    if (report === "finance") return financeQuery.data ? buildFinance(financeQuery.data) : null;
    if (!salesQuery.data) return null;
    return report === "sales" ? buildSales(salesQuery.data.sales) : buildTax(salesQuery.data.sales);
  }, [report, products, financeQuery.data, salesQuery.data]);
  const [text, setText] = useState("");
  const searchAll = useUIStore((s) => s.openSearch);
  const sections = useMemo(() => (data ? data.sections.map((s) => matchingRows(s, text)) : []), [data, text]);
  const dateFiltered = report !== "inventory";
  const failed = dateFiltered && !data && query.error;

  const activeMeta = REPORTS.find((r) => r.value === report)!;
  const ActiveIcon = activeMeta.icon;

  function handleExport() {
    if (!data) return;
    const primary = sections[0];
    const suffix = dateFiltered ? `${toInputValue(range.start)}-to-${toInputValue(range.end)}` : "current";
    downloadCSV(`${report}-${primary.key}-${suffix}`, primary.headers, primary.rows);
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
          <Button size="sm" onClick={handleExport} disabled={!data || !!failed}>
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

      {dateFiltered && <DateRangeFilter value={filter} onChange={setFilter} />}

      {/* Active range summary */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="muted" className="gap-1.5">
          <ActiveIcon className="size-3.5 text-brand" />
          {activeMeta.label}
        </Badge>
        {dateFiltered ? (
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
          {dateFiltered ? range.label : "Live stock snapshot"} &middot; generated{" "}
          {new Date().toLocaleDateString("en-GB")}
        </p>
      </div>

      <UnsentNote />
      {!data ? (
        <QueryState error={failed || null} onRetry={() => void query.refetch()} />
      ) : (
      <div className={cn("space-y-6 transition-opacity", dateFiltered && query.isPlaceholderData && "opacity-50")}>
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

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          value={text}
          onChange={setText}
          placeholder={SEARCH_HINT[report]}
          label="Search this report"
          className="min-w-[200px] max-w-sm flex-1 print:hidden"
        />
        {text.trim() && (
          <p className="text-sm text-muted-foreground">
            Only rows matching “{text.trim()}” are listed. The figures at the top are for the whole {dateFiltered ? "period" : "stock"}.
          </p>
        )}
      </div>

      {/* Detail tables */}
      {sections.map((section, si) => (
        <Card key={section.key} className="overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <ActiveIcon className="size-4 text-brand" />
              {section.title}
            </h3>
            <Badge variant="muted">
              {formatNumber(section.rows.length)}
              {section.rows.length < data.sections[si].rows.length && ` of ${formatNumber(data.sections[si].rows.length)}`} rows
            </Badge>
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
                      {data.sections[si].rows.length > 0 ? (
                        <NoMatches query={text} what="rows" onClear={() => setText("")} onSearchAll={() => searchAll(text.trim())} />
                      ) : (
                        section.empty
                      )}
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
      )}
    </div>
  );
}
