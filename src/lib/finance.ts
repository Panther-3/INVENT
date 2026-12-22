// Finance types and arithmetic shared by the API, the Finance page and Reports,
// so every screen works out profit the same way.

export const EXPENSE_CATEGORIES = [
  "Restocking",
  "Rent & utilities",
  "Salaries & wages",
  "Transport & logistics",
  "Marketing",
  "Miscellaneous",
] as const;

/**
 * Buying stock swaps cash for goods; it only becomes a cost when the goods are
 * sold (cost of goods sold). Counting both would charge the same item twice, so
 * this category is money out but not an operating expense.
 */
export const STOCK_PURCHASE_CATEGORY = "Restocking";

/** What was recorded in one period (a day, a month, or the whole range). */
export interface PeriodFigures {
  saleCount: number;
  sales: number; // before tax and discounts
  discounts: number;
  returns: number;
  tax: number; // collected for the tax authority, not income
  cogs: number; // cost of items sold, less cost of returned items put back in stock
  opex: number;
}

export interface DayFigures extends PeriodFigures {
  day: string; // YYYY-MM-DD
}

export interface FinanceTransaction {
  id: string;
  at: string; // ISO
  type: "income" | "expense";
  category: string;
  description: string;
  method: string | null;
  amount: number;
}

export interface FinanceData {
  current: PeriodFigures;
  previous: PeriodFigures; // the same number of days immediately before
  previousDays: number;
  days: DayFigures[]; // only days with activity
  expensesByCategory: { category: string; amount: number }[]; // operating only
  stockPurchases: number;
  moneyIn: number;
  moneyOut: number;
  transactions: FinanceTransaction[]; // newest first
  transactionCount: number; // may exceed transactions.length
}

export const EMPTY_FIGURES: PeriodFigures = {
  saleCount: 0, sales: 0, discounts: 0, returns: 0, tax: 0, cogs: 0, opex: 0,
};

export function sumFigures(rows: PeriodFigures[]): PeriodFigures {
  const t = { ...EMPTY_FIGURES };
  for (const r of rows) {
    for (const k of Object.keys(t) as (keyof PeriodFigures)[]) t[k] += r[k];
  }
  return t;
}

/** Subtotals of the profit and loss statement. Margins are null when there is no revenue. */
export function profit(f: PeriodFigures) {
  const revenue = f.sales - f.discounts - f.returns;
  const grossProfit = revenue - f.cogs;
  const net = grossProfit - f.opex;
  return {
    revenue,
    grossProfit,
    expenses: f.cogs + f.opex,
    net,
    grossMargin: revenue > 0 ? (grossProfit / revenue) * 100 : null,
    netMargin: revenue > 0 ? (net / revenue) * 100 : null,
  };
}

export const formatPct = (v: number | null) => (v === null ? "—" : `${v.toFixed(1)}%`);

export interface PnlLine {
  label: string;
  value: number;
  kind?: "deduction" | "subtotal" | "category" | "total";
  note?: string;
}

/** The profit and loss statement, line by line. */
export function pnlLines(data: FinanceData): PnlLine[] {
  const f = data.current;
  const p = profit(f);
  return [
    { label: "Sales (before tax)", value: f.sales },
    { label: "Less: discounts", value: -f.discounts, kind: "deduction" },
    { label: "Less: returns & refunds", value: -f.returns, kind: "deduction" },
    { label: "Net revenue", value: p.revenue, kind: "subtotal" },
    { label: "Less: cost of goods sold", value: -f.cogs, kind: "deduction" },
    { label: "Gross profit", value: p.grossProfit, kind: "subtotal", note: p.grossMargin === null ? undefined : `${formatPct(p.grossMargin)} margin` },
    ...data.expensesByCategory.map((e): PnlLine => ({ label: e.category, value: -e.amount, kind: "category" })),
    { label: "Total operating expenses", value: -f.opex },
    { label: "Net profit", value: p.net, kind: "total", note: p.netMargin === null ? undefined : `${formatPct(p.netMargin)} margin` },
  ];
}
