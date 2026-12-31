import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, readRange, requireAny } from "@/lib/api";
import { PAYMENTS, paidOn } from "@/lib/sales-server";
import { applyDirect } from "@/lib/sync-server";

/** Record one sale (see lib/sync-server.ts for the rules). */
export const POST = (req: Request) => applyDirect(req, "sale");

/** Sales in a date range, in the shape the Reports page works with. */
export async function GET(req: Request) {
  const auth = await requireAny("reports:view", "finance:view");
  if (auth instanceof NextResponse) return auth;
  const range = readRange(req);
  if (range instanceof NextResponse) return range;

  try {
    const sales = await prisma.sale.findMany({
      where: {
        businessId: auth.businessId,
        status: "COMPLETED",
        createdAt: { gte: range.from, lte: range.to },
      },
      orderBy: { createdAt: "desc" },
      include: { items: true, payments: PAYMENTS, customer: { select: { name: true } }, cashier: { select: { name: true } } },
    });
    return NextResponse.json({
      sales: sales.map((s) => ({
        id: s.id,
        reference: s.reference,
        dateTime: s.createdAt.toISOString(),
        subtotal: Number(s.subtotal),
        discount: Number(s.discount),
        tax: Number(s.tax),
        ...paidOn(s),
        customer: s.customer?.name ?? null,
        cashier: s.cashier.name,
        itemCount: s.items.reduce((a, i) => a + i.quantity, 0),
        lines: s.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: Number(i.unitPrice) })),
      })),
    });
  } catch (e) {
    return dbFail(e);
  }
}
