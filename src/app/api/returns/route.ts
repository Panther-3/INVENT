import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, errorCode, fail, recordedAt, requireAny, round2 } from "@/lib/api";

const schema = z.object({
  id: z.string().min(8).max(64),
  createdAt: z.string().datetime(),
  reference: z.string().max(60).optional(),
  customerName: z.string().max(200).optional(),
  method: z.enum(["Cash", "Mobile Money", "Card", "Store credit"]),
  items: z
    .array(
      z.object({
        sku: z.string().max(120),
        name: z.string().min(1).max(300),
        quantity: z.number().positive(),
        unitPrice: z.number().min(0),
        unitCost: z.number().min(0),
        reason: z.string().max(40),
        restock: z.boolean(),
      })
    )
    .min(1)
    .max(500),
});

export async function POST(req: Request) {
  const auth = await requireAny("returns:use");
  if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Invalid return");
  const r = parsed.data;

  try {
    await prisma.saleReturn.create({
      data: {
        id: r.id,
        businessId: auth.businessId,
        recordedById: auth.sub,
        reference: r.reference || null,
        customerName: r.customerName || null,
        method: r.method,
        refundTotal: round2(r.items.reduce((a, i) => a + i.unitPrice * i.quantity, 0)),
        restockedCost: round2(r.items.reduce((a, i) => a + (i.restock ? i.unitCost * i.quantity : 0), 0)),
        items: r.items,
        createdAt: recordedAt(r.createdAt),
      },
    });
    return NextResponse.json({ id: r.id }, { status: 201 });
  } catch (e) {
    if (errorCode(e) === "P2002") return NextResponse.json({ id: r.id }); // already saved
    return dbFail(e);
  }
}
