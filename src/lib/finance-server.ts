// Day-by-day figures from the database, shared by Finance and the dashboard so
// both always show the same profit.
import { prisma } from "@/lib/prisma";
import { EMPTY_FIGURES, STOCK_PURCHASE_CATEGORY, type DayFigures } from "@/lib/finance";

// Prisma stores UTC in columns without a time zone. Passing plain UTC text and
// casting keeps the comparison independent of the database's own time zone.
export const utc = (d: Date) => d.toISOString().slice(0, 23).replace("T", " ");

/** One row per day with activity, oldest first. `tz` is minutes ahead of UTC, so days are the shop's days. */
export async function dayFigures(biz: string, from: Date, to: Date, tz: number): Promise<DayFigures[]> {
  const [a, b] = [utc(from), utc(to)];
  const [sales, returns, expenses] = await Promise.all([
    prisma.$queryRaw<{ day: string; n: number; sales: number; discounts: number; tax: number; cogs: number }[]>`
      SELECT to_char(s."createdAt" + make_interval(mins => ${tz}::int), 'YYYY-MM-DD') AS day,
             count(*)::int AS n,
             sum(s."subtotal")::float8 AS sales,
             sum(s."discount")::float8 AS discounts,
             sum(s."tax")::float8 AS tax,
             coalesce(sum(c.cost), 0)::float8 AS cogs
      FROM "Sale" s
      LEFT JOIN LATERAL (
        SELECT sum(i."unitCost" * i."quantity") AS cost FROM "SaleItem" i WHERE i."saleId" = s."id"
      ) c ON true
      WHERE s."businessId" = ${biz} AND s."status" = 'COMPLETED'
        AND s."createdAt" >= ${a}::timestamp AND s."createdAt" <= ${b}::timestamp
      GROUP BY 1`,
    prisma.$queryRaw<{ day: string; refunds: number; restocked: number }[]>`
      SELECT to_char("createdAt" + make_interval(mins => ${tz}::int), 'YYYY-MM-DD') AS day,
             sum("refundTotal")::float8 AS refunds,
             sum("restockedCost")::float8 AS restocked
      FROM "SaleReturn"
      WHERE "businessId" = ${biz}
        AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp
      GROUP BY 1`,
    prisma.$queryRaw<{ day: string; amount: number }[]>`
      SELECT to_char("incurredAt" + make_interval(mins => ${tz}::int), 'YYYY-MM-DD') AS day,
             sum("amount")::float8 AS amount
      FROM "Expense"
      WHERE "businessId" = ${biz} AND "status" = 'PAID' AND "category" <> ${STOCK_PURCHASE_CATEGORY}
        AND "incurredAt" >= ${a}::timestamp AND "incurredAt" <= ${b}::timestamp
      GROUP BY 1`,
  ]);

  const byDay = new Map<string, DayFigures>();
  const at = (day: string) => {
    const row = byDay.get(day) ?? { ...EMPTY_FIGURES, day };
    byDay.set(day, row);
    return row;
  };
  for (const r of sales) {
    const d = at(r.day);
    d.saleCount += r.n;
    d.sales += r.sales;
    d.discounts += r.discounts;
    d.tax += r.tax;
    d.cogs += r.cogs;
  }
  for (const r of returns) {
    const d = at(r.day);
    d.returns += r.refunds;
    d.cogs -= r.restocked;
  }
  for (const r of expenses) at(r.day).opex += r.amount;
  return [...byDay.values()].sort((x, y) => x.day.localeCompare(y.day));
}
