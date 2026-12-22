import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, fail, requireAny } from "@/lib/api";
import {
  EMPTY_FIGURES,
  STOCK_PURCHASE_CATEGORY,
  sumFigures,
  type DayFigures,
  type FinanceData,
  type FinanceTransaction,
} from "@/lib/finance";

const MAX_TRANSACTIONS = 1000;
const DAY_MS = 86_400_000;

const query = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
  // Minutes ahead of UTC, so "a day" means the shop's day.
  tz: z.coerce.number().int().min(-840).max(840),
});

// Prisma stores UTC in columns without a time zone. Passing plain UTC text and
// casting keeps the comparison independent of the database's own time zone.
const utc = (d: Date) => d.toISOString().slice(0, 23).replace("T", " ");

/** Everything the Finance page shows for a date range, worked out from recorded transactions. */
export async function GET(req: Request) {
  const auth = await requireAny("finance:view", "reports:view");
  if (auth instanceof NextResponse) return auth;
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return fail(400, "Invalid date range");

  const from = new Date(parsed.data.from);
  const to = new Date(parsed.data.to);
  if (to < from) return fail(400, "The end date is before the start date");
  const { tz } = parsed.data;
  const biz = auth.businessId;

  const previousDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / DAY_MS));
  const prevFrom = new Date(from.getTime() - previousDays * DAY_MS);
  const firstDay = new Date(from.getTime() + tz * 60_000).toISOString().slice(0, 10);
  const [a, b, p] = [utc(from), utc(to), utc(prevFrom)];

  try {
    const [sales, returns, expenses, categories, payments, transactions, counts] = await Promise.all([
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
          AND s."createdAt" >= ${p}::timestamp AND s."createdAt" <= ${b}::timestamp
        GROUP BY 1`,
      prisma.$queryRaw<{ day: string; refunds: number; restocked: number }[]>`
        SELECT to_char("createdAt" + make_interval(mins => ${tz}::int), 'YYYY-MM-DD') AS day,
               sum("refundTotal")::float8 AS refunds,
               sum("restockedCost")::float8 AS restocked
        FROM "SaleReturn"
        WHERE "businessId" = ${biz}
          AND "createdAt" >= ${p}::timestamp AND "createdAt" <= ${b}::timestamp
        GROUP BY 1`,
      prisma.$queryRaw<{ day: string; amount: number }[]>`
        SELECT to_char("incurredAt" + make_interval(mins => ${tz}::int), 'YYYY-MM-DD') AS day,
               sum("amount")::float8 AS amount
        FROM "Expense"
        WHERE "businessId" = ${biz} AND "status" = 'PAID' AND "category" <> ${STOCK_PURCHASE_CATEGORY}
          AND "incurredAt" >= ${p}::timestamp AND "incurredAt" <= ${b}::timestamp
        GROUP BY 1`,
      prisma.$queryRaw<{ category: string; amount: number }[]>`
        SELECT "category", sum("amount")::float8 AS amount
        FROM "Expense"
        WHERE "businessId" = ${biz} AND "status" = 'PAID'
          AND "incurredAt" >= ${a}::timestamp AND "incurredAt" <= ${b}::timestamp
        GROUP BY 1 ORDER BY 2 DESC`,
      prisma.$queryRaw<{ type: string; amount: number }[]>`
        SELECT "type"::text AS type, sum("amount")::float8 AS amount
        FROM "AccountPayment"
        WHERE "businessId" = ${biz}
          AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp
        GROUP BY 1`,
      // Money in and out. Refunds given as store credit move no cash, so they
      // appear in the P&L but not here.
      prisma.$queryRaw<(Omit<FinanceTransaction, "at"> & { at: Date })[]>`
        SELECT * FROM (
          SELECT s."id", s."createdAt" AS at, 'income' AS type, 'Sales' AS category,
                 'Sale ' || s."reference" AS description,
                 (SELECT CASE y."method" WHEN 'CASH' THEN 'Cash' WHEN 'MOBILE_MONEY' THEN 'Mobile Money'
                                         WHEN 'CARD' THEN 'Card' ELSE 'Split' END
                  FROM "Payment" y WHERE y."saleId" = s."id" LIMIT 1) AS method,
                 s."total"::float8 AS amount
          FROM "Sale" s WHERE s."businessId" = ${biz} AND s."status" = 'COMPLETED'
            AND s."createdAt" >= ${a}::timestamp AND s."createdAt" <= ${b}::timestamp
          UNION ALL
          SELECT "id", "incurredAt", 'expense', "category", coalesce("description", "category"), "method", "amount"::float8
          FROM "Expense" WHERE "businessId" = ${biz} AND "status" = 'PAID'
            AND "incurredAt" >= ${a}::timestamp AND "incurredAt" <= ${b}::timestamp
          UNION ALL
          SELECT "id", "createdAt", 'expense', 'Refund',
                 'Refund' || coalesce(' to ' || "customerName", '') || coalesce(' (' || "reference" || ')', ''),
                 "method", "refundTotal"::float8
          FROM "SaleReturn" WHERE "businessId" = ${biz} AND "method" <> 'Store credit'
            AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp
          UNION ALL
          SELECT "id", "createdAt",
                 CASE "type" WHEN 'CUSTOMER' THEN 'income' ELSE 'expense' END,
                 CASE "type" WHEN 'CUSTOMER' THEN 'Credit payment' ELSE 'Supplier payment' END,
                 "partyName" || coalesce(' (' || "reference" || ')', ''),
                 "method", "amount"::float8
          FROM "AccountPayment" WHERE "businessId" = ${biz}
            AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp
        ) t ORDER BY at DESC LIMIT ${MAX_TRANSACTIONS}`,
      prisma.$queryRaw<{ sales: number; tx: number; expenses: number; refunds: number }[]>`
        SELECT
          (SELECT coalesce(sum("total"), 0) FROM "Sale" WHERE "businessId" = ${biz} AND "status" = 'COMPLETED'
             AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp)::float8 AS sales,
          (SELECT coalesce(sum("amount"), 0) FROM "Expense" WHERE "businessId" = ${biz} AND "status" = 'PAID'
             AND "incurredAt" >= ${a}::timestamp AND "incurredAt" <= ${b}::timestamp)::float8 AS expenses,
          (SELECT coalesce(sum("refundTotal"), 0) FROM "SaleReturn" WHERE "businessId" = ${biz} AND "method" <> 'Store credit'
             AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp)::float8 AS refunds,
          ((SELECT count(*) FROM "Sale" WHERE "businessId" = ${biz} AND "status" = 'COMPLETED'
             AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp)
           + (SELECT count(*) FROM "Expense" WHERE "businessId" = ${biz} AND "status" = 'PAID'
             AND "incurredAt" >= ${a}::timestamp AND "incurredAt" <= ${b}::timestamp)
           + (SELECT count(*) FROM "SaleReturn" WHERE "businessId" = ${biz} AND "method" <> 'Store credit'
             AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp)
           + (SELECT count(*) FROM "AccountPayment" WHERE "businessId" = ${biz}
             AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp))::int AS tx`,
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

    const all = [...byDay.values()].sort((x, y) => x.day.localeCompare(y.day));
    const days = all.filter((d) => d.day >= firstDay);
    const paid = (type: string) => payments.find((x) => x.type === type)?.amount ?? 0;
    const restocking = categories.find((c) => c.category === STOCK_PURCHASE_CATEGORY)?.amount ?? 0;

    const data: FinanceData = {
      current: sumFigures(days),
      previous: sumFigures(all.filter((d) => d.day < firstDay)),
      previousDays,
      days,
      expensesByCategory: categories.filter((c) => c.category !== STOCK_PURCHASE_CATEGORY),
      stockPurchases: restocking + paid("SUPPLIER"),
      moneyIn: counts[0].sales + paid("CUSTOMER"),
      moneyOut: counts[0].expenses + counts[0].refunds + paid("SUPPLIER"),
      transactions: transactions.map((t) => ({ ...t, at: t.at.toISOString() })),
      transactionCount: counts[0].tx,
    };
    return NextResponse.json(data);
  } catch (e) {
    return dbFail(e);
  }
}
