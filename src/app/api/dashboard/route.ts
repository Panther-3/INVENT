import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, requireAny } from "@/lib/api";
import type { DashboardData } from "@/lib/dashboard";
import { profit, sumFigures, type PeriodFigures } from "@/lib/finance";
import { dayFigures, utc } from "@/lib/finance-server";

const DAY_MS = 86_400_000;
const METHOD_LABEL = { CASH: "Cash", MOBILE_MONEY: "Mobile Money", CARD: "Card", SPLIT: "Split" } as const;

/** What customers were charged, as on the receipts. */
const charged = (f: PeriodFigures) => f.sales - f.discounts + f.tax;

/** Everything on the owner's dashboard. `tz` is minutes ahead of UTC, so "today" is the shop's today. */
export async function GET(req: Request) {
  const auth = await requireAny("finance:view");
  if (auth instanceof NextResponse) return auth;
  const biz = auth.businessId;

  const asked = Number(new URL(req.url).searchParams.get("tz") ?? 0);
  const tz = Number.isInteger(asked) && Math.abs(asked) <= 840 ? asked : 0;
  const now = new Date();
  const local = new Date(now.getTime() + tz * 60_000);
  const [y, m, d] = [local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()];
  const midnight = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm, dd) - tz * 60_000);
  const dayKey = (at: Date) => new Date(at.getTime() + tz * 60_000).toISOString().slice(0, 10);

  const today = midnight(y, m, d);
  const weekStart = midnight(y, m, d - 6);
  const monthStart = midnight(y, m, 1);
  const lastMonthStart = midnight(y, m - 1, 1);
  // Compare like with like: a morning against yesterday's morning, and the 5th
  // of this month against the first five days of last month.
  const lastMonthSameDay = new Date(
    Math.min(lastMonthStart.getTime() + (now.getTime() - monthStart.getTime()), monthStart.getTime() - 1)
  );

  try {
    const [days, yesterday, lastMonth, totals, stock, orders, categories, recent] = await Promise.all([
      dayFigures(biz, weekStart < monthStart ? weekStart : monthStart, now, tz),
      dayFigures(biz, midnight(y, m, d - 1), new Date(now.getTime() - DAY_MS), tz),
      dayFigures(biz, lastMonthStart, lastMonthSameDay, tz),
      prisma.$queryRaw<{ sold: number; refunded: number; since: Date | null }[]>`
        SELECT coalesce(sum("subtotal" - "discount"), 0)::float8 AS sold,
               min("createdAt") AS since,
               (SELECT coalesce(sum("refundTotal"), 0) FROM "SaleReturn" WHERE "businessId" = ${biz})::float8 AS refunded
        FROM "Sale" WHERE "businessId" = ${biz} AND "status" = 'COMPLETED'`,
      prisma.$queryRaw<{ value: number; low: number; out: number; products: number }[]>`
        SELECT coalesce(sum("costPrice" * "quantity"), 0)::float8 AS value,
               count(*) FILTER (WHERE "quantity" <= "reorderLevel")::int AS low,
               count(*) FILTER (WHERE "quantity" <= 0)::int AS out,
               count(*)::int AS products
        FROM "Product" WHERE "businessId" = ${biz} AND "isActive"`,
      prisma.$queryRaw<{ pending: number; value: number; overdue: number }[]>`
        SELECT count(*)::int AS pending,
               coalesce(sum("total"), 0)::float8 AS value,
               count(*) FILTER (WHERE "expectedDate" < ${dayKey(now)}::date)::int AS overdue
        FROM "PurchaseOrder" WHERE "businessId" = ${biz} AND "status" = 'ORDERED'`,
      prisma.$queryRaw<{ name: string; amount: number }[]>`
        SELECT coalesce(c."name", 'Uncategorised') AS name, sum(i."lineTotal")::float8 AS amount
        FROM "SaleItem" i
        JOIN "Sale" s ON s."id" = i."saleId"
        LEFT JOIN "Product" p ON p."id" = i."productId"
        LEFT JOIN "Category" c ON c."id" = p."categoryId"
        WHERE s."businessId" = ${biz} AND s."status" = 'COMPLETED'
          AND s."createdAt" >= ${utc(monthStart)}::timestamp AND s."createdAt" <= ${utc(now)}::timestamp
        GROUP BY 1 ORDER BY 2 DESC, 1`,
      prisma.sale.findMany({
        where: { businessId: biz, status: "COMPLETED" },
        orderBy: { createdAt: "desc" },
        take: 8,
        include: {
          cashier: { select: { name: true } },
          payments: { select: { method: true }, take: 1 },
          items: { select: { quantity: true } },
        },
      }),
    ]);

    const todayFigures = sumFigures(days.filter((x) => x.day === dayKey(today)));
    const monthFigures = sumFigures(days.filter((x) => x.day >= dayKey(monthStart)));
    const lastMonthFigures = sumFigures(lastMonth);
    const month = profit(monthFigures);
    const before = profit(lastMonthFigures);

    const data: DashboardData = {
      salesToday: {
        amount: charged(todayFigures),
        count: todayFigures.saleCount,
        previous: charged(sumFigures(yesterday)),
      },
      salesMonth: {
        amount: charged(monthFigures),
        count: monthFigures.saleCount,
        previous: charged(lastMonthFigures),
      },
      month: {
        revenue: month.revenue,
        expenses: month.expenses,
        net: month.net,
        previousExpenses: before.expenses,
        previousNet: before.net,
      },
      allTime: { revenue: totals[0].sold - totals[0].refunded, since: totals[0].since?.toISOString() ?? null },
      stock: stock[0],
      orders: orders[0],
      week: Array.from({ length: 7 }, (_, i) => {
        const day = dayKey(midnight(y, m, d - 6 + i));
        const f = sumFigures(days.filter((x) => x.day === day));
        return { day, sales: charged(f), net: profit(f).net };
      }),
      categories,
      recent: recent.map((s) => ({
        id: s.id,
        reference: s.reference,
        soldBy: s.cashier.name,
        method: s.payments[0] ? METHOD_LABEL[s.payments[0].method] : "—",
        itemCount: s.items.reduce((a, i) => a + i.quantity, 0),
        at: s.createdAt.toISOString(),
        total: Number(s.total),
      })),
    };
    return NextResponse.json(data);
  } catch (e) {
    return dbFail(e);
  }
}
