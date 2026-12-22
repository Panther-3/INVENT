import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, errorCode, fail, recordedAt, requireAny, round2 } from "@/lib/api";

const METHOD_TO_DB = { Cash: "CASH", "Mobile Money": "MOBILE_MONEY", Card: "CARD" } as const;
const METHOD_LABEL = { CASH: "Cash", MOBILE_MONEY: "Mobile Money", CARD: "Card", SPLIT: "Split" } as const;

const schema = z.object({
  id: z.string().min(8).max(64),
  reference: z.string().min(1).max(40),
  createdAt: z.string().datetime(),
  method: z.enum(["Cash", "Mobile Money", "Card"]),
  tax: z.number().min(0),
  discount: z.number().min(0).default(0),
  items: z
    .array(
      z.object({
        sku: z.string().max(120),
        name: z.string().min(1).max(300),
        unitPrice: z.number().positive(),
        unitCost: z.number().min(0),
        quantity: z.number().int().positive(),
      })
    )
    .min(1)
    .max(500),
});

/** Record a POS sale. Sending the same id twice is safe: it is stored once. */
export async function POST(req: Request) {
  const auth = await requireAny("pos:use");
  if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Invalid sale");
  const s = parsed.data;

  try {
    const known = await prisma.product.findMany({
      where: { businessId: auth.businessId, sku: { in: s.items.map((i) => i.sku) } },
      select: { id: true, sku: true },
    });
    const productId = new Map(known.map((p) => [p.sku, p.id]));

    const items = s.items.map((i) => ({
      productId: productId.get(i.sku) ?? null,
      name: i.name,
      unitPrice: i.unitPrice,
      unitCost: i.unitCost,
      quantity: i.quantity,
      lineTotal: round2(i.unitPrice * i.quantity),
    }));
    const subtotal = round2(items.reduce((a, i) => a + i.lineTotal, 0));
    const tax = round2(s.tax);
    const discount = round2(s.discount);
    const total = round2(subtotal - discount + tax);
    if (total < 0) return fail(400, "Discount is larger than the sale");
    const createdAt = recordedAt(s.createdAt);

    await prisma.sale.create({
      data: {
        id: s.id,
        businessId: auth.businessId,
        cashierId: auth.sub,
        reference: s.reference,
        subtotal,
        discount,
        tax,
        total,
        createdAt,
        items: { create: items },
        payments: { create: { method: METHOD_TO_DB[s.method], amount: total, createdAt } },
      },
    });
    return NextResponse.json({ id: s.id }, { status: 201 });
  } catch (e) {
    if (errorCode(e) === "P2002") {
      const existing = await prisma.sale.findFirst({
        where: { id: s.id, businessId: auth.businessId },
        select: { id: true },
      });
      return existing ? NextResponse.json({ id: s.id }) : fail(409, "That receipt number is already used");
    }
    return dbFail(e);
  }
}

/** Sales in a date range, in the shape the Reports page works with. */
export async function GET(req: Request) {
  const auth = await requireAny("reports:view", "finance:view");
  if (auth instanceof NextResponse) return auth;
  const q = new URL(req.url).searchParams;
  const range = z
    .object({ from: z.string().datetime(), to: z.string().datetime() })
    .safeParse({ from: q.get("from"), to: q.get("to") });
  if (!range.success) return fail(400, "Invalid date range");

  try {
    const sales = await prisma.sale.findMany({
      where: {
        businessId: auth.businessId,
        status: "COMPLETED",
        createdAt: { gte: new Date(range.data.from), lte: new Date(range.data.to) },
      },
      orderBy: { createdAt: "desc" },
      include: { items: true, payments: { take: 1 } },
    });
    return NextResponse.json({
      sales: sales.map((s) => ({
        id: s.id,
        reference: s.reference,
        dateTime: s.createdAt.toISOString(),
        method: s.payments[0] ? METHOD_LABEL[s.payments[0].method] : "—",
        subtotal: Number(s.subtotal),
        discount: Number(s.discount),
        tax: Number(s.tax),
        total: Number(s.total),
        itemCount: s.items.reduce((a, i) => a + i.quantity, 0),
        lines: s.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: Number(i.unitPrice) })),
      })),
    });
  } catch (e) {
    return dbFail(e);
  }
}
