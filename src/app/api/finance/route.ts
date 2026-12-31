import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, readRange, requireAny } from "@/lib/api";
import {
  STOCK_PURCHASE_CATEGORY,
  sumFigures,
  type FinanceData,
  type FinanceTransaction,
} from "@/lib/finance";
import { dayFigures, utc } from "@/lib/finance-server";
import { termsOf } from "@/lib/search";
import { matchesSql } from "@/lib/search-server";

const MAX_TRANSACTIONS = 1000;
const DAY_MS = 86_400_000;

// Money received when a sale "s" was made. The unpaid part of a credit sale is
// revenue, but it only becomes money in when the customer pays it.
const PAID = Prisma.sql`(
  SELECT CASE WHEN s."customerId" IS NULL THEN s."total"
              ELSE coalesce((SELECT sum(y."amount") FROM "Payment" y WHERE y."saleId" = s."id"), 0) END AS paid
)`;

/**
 * Everything the Finance page shows for a date range, worked out from recorded
 * transactions. With ?q= it lists only the transactions that match.
 */
export async function GET(req: Request) {
  const auth = await requireAny("finance:view", "reports:view");
  if (auth instanceof NextResponse) return auth;
  const range = readRange(req);
  if (range instanceof NextResponse) return range;
  const { from, to, tz } = range;
  const biz = auth.businessId;

  const previousDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / DAY_MS));
  const prevFrom = new Date(from.getTime() - previousDays * DAY_MS);
  const firstDay = new Date(from.getTime() + tz * 60_000).toISOString().slice(0, 10);
  const [a, b] = [utc(from), utc(to)];

  const terms = termsOf(new URL(req.url).searchParams.get("q") ?? "");
  const matching = terms.length
    ? Prisma.sql`WHERE ${matchesSql(terms, tz, {
        text: [Prisma.sql`t."description"`, Prisma.sql`t."category"`, Prisma.sql`t."method"`],
        amounts: [Prisma.sql`t."amount"::numeric`],
        at: Prisma.sql`t."at"`,
      })}`
    : Prisma.empty;

  // Money in and out. Refunds given as store credit move no cash, so they
  // appear in the P&L but not here.
  const listTransactions = () =>
    prisma.$queryRaw<(Omit<FinanceTransaction, "at"> & { at: Date })[]>`
        SELECT * FROM (
          SELECT s."id", s."createdAt" AS at, 'income' AS type, 'Sales' AS category,
                 'Sale ' || s."reference" || CASE WHEN m.paid < s."total" THEN ' (part paid)' ELSE '' END AS description,
                 (SELECT CASE y."method" WHEN 'CASH' THEN 'Cash' WHEN 'MOBILE_MONEY' THEN 'Mobile Money'
                                         WHEN 'CARD' THEN 'Card' ELSE 'Split' END
                  FROM "Payment" y WHERE y."saleId" = s."id" LIMIT 1) AS method,
                 m.paid::float8 AS amount
          FROM "Sale" s CROSS JOIN LATERAL ${PAID} m
          WHERE m.paid > 0 AND s."businessId" = ${biz} AND s."status" = 'COMPLETED'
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
        ) t ${matching} ORDER BY at DESC LIMIT ${MAX_TRANSACTIONS}`;

  try {
    if (terms.length) {
      const list = await listTransactions();
      return NextResponse.json({ transactions: list.map((t) => ({ ...t, at: t.at.toISOString() })) });
    }
    const [all, categories, payments, transactions, counts] = await Promise.all([
      dayFigures(biz, prevFrom, to, tz),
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
      listTransactions(),
      prisma.$queryRaw<{ sales: number; tx: number; expenses: number; refunds: number }[]>`
        SELECT
          (SELECT coalesce(sum(m.paid), 0) FROM "Sale" s CROSS JOIN LATERAL ${PAID} m
             WHERE s."businessId" = ${biz} AND s."status" = 'COMPLETED'
             AND s."createdAt" >= ${a}::timestamp AND s."createdAt" <= ${b}::timestamp)::float8 AS sales,
          (SELECT coalesce(sum("amount"), 0) FROM "Expense" WHERE "businessId" = ${biz} AND "status" = 'PAID'
             AND "incurredAt" >= ${a}::timestamp AND "incurredAt" <= ${b}::timestamp)::float8 AS expenses,
          (SELECT coalesce(sum("refundTotal"), 0) FROM "SaleReturn" WHERE "businessId" = ${biz} AND "method" <> 'Store credit'
             AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp)::float8 AS refunds,
          ((SELECT count(*) FROM "Sale" s CROSS JOIN LATERAL ${PAID} m
             WHERE m.paid > 0 AND s."businessId" = ${biz} AND s."status" = 'COMPLETED'
             AND s."createdAt" >= ${a}::timestamp AND s."createdAt" <= ${b}::timestamp)
           + (SELECT count(*) FROM "Expense" WHERE "businessId" = ${biz} AND "status" = 'PAID'
             AND "incurredAt" >= ${a}::timestamp AND "incurredAt" <= ${b}::timestamp)
           + (SELECT count(*) FROM "SaleReturn" WHERE "businessId" = ${biz} AND "method" <> 'Store credit'
             AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp)
           + (SELECT count(*) FROM "AccountPayment" WHERE "businessId" = ${biz}
             AND "createdAt" >= ${a}::timestamp AND "createdAt" <= ${b}::timestamp))::int AS tx`,
    ]);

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
