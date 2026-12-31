import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, requireAny } from "@/lib/api";
import type { MySalesData } from "@/lib/my-sales";
import { PAYMENTS, paidOn } from "@/lib/sales-server";

/** The signed-in person's own sales, whichever till they were made on. `tz` is minutes ahead of UTC. */
export async function GET(req: Request) {
  const auth = await requireAny("pos:use");
  if (auth instanceof NextResponse) return auth;
  const { businessId, sub: userId } = auth;

  const asked = Number(new URL(req.url).searchParams.get("tz") ?? 0);
  const tz = Number.isInteger(asked) && Math.abs(asked) <= 840 ? asked : 0;
  const local = new Date(Date.now() + tz * 60_000);
  const [y, m, d] = [local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()];
  const today = { gte: new Date(Date.UTC(y, m, d) - tz * 60_000) };
  const thisMonth = { gte: new Date(Date.UTC(y, m, 1) - tz * 60_000) };
  const mine = { businessId, cashierId: userId, status: "COMPLETED" as const };

  try {
    const [sales, month, refunds, repayments] = await Promise.all([
      prisma.sale.findMany({
        where: { ...mine, createdAt: today },
        orderBy: { createdAt: "desc" },
        include: { payments: PAYMENTS, items: { select: { name: true, quantity: true, unitPrice: true } }, customer: { select: { id: true, name: true, phone: true } } },
      }),
      prisma.sale.aggregate({ where: { ...mine, createdAt: thisMonth }, _sum: { total: true }, _count: { _all: true } }),
      prisma.saleReturn.aggregate({
        where: { businessId, recordedById: userId, method: "Cash", createdAt: today },
        _sum: { refundTotal: true },
      }),
      prisma.accountPayment.aggregate({
        where: { businessId, recordedById: userId, type: "CUSTOMER", method: "Cash", createdAt: today },
        _sum: { amount: true },
      }),
    ]);
    const data: MySalesData = {
      day: local.toISOString().slice(0, 10),
      today: sales.map((s) => ({
        id: s.id,
        reference: s.reference,
        at: s.createdAt.toISOString(),
        itemCount: s.items.reduce((a, i) => a + i.quantity, 0),
        ...paidOn(s),
        customer: s.customer ? { id: s.customer.id, name: s.customer.name, phone: s.customer.phone ?? undefined } : null,
        subtotal: Number(s.subtotal),
        discount: Number(s.discount),
        tax: Number(s.tax),
        lines: s.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: Number(i.unitPrice) })),
      })),
      month: { amount: Number(month._sum.total ?? 0), count: month._count._all },
      cashRefunds: Number(refunds._sum.refundTotal ?? 0),
      cashRepayments: Number(repayments._sum.amount ?? 0),
    };
    return NextResponse.json(data);
  } catch (e) {
    return dbFail(e);
  }
}
