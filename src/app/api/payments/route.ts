import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, errorCode, fail, recordedAt, requireAny, round2 } from "@/lib/api";

const schema = z.object({
  id: z.string().min(8).max(64),
  createdAt: z.string().datetime(),
  type: z.enum(["CUSTOMER", "SUPPLIER"]),
  partyName: z.string().min(1).max(200),
  reference: z.string().max(60).optional(),
  method: z.string().max(40).optional(),
  amount: z.number().positive(),
});

/** Payments on account: customers settling credit, or us settling a supplier order. */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Invalid payment");
  const p = parsed.data;

  // Every role that can open the page can record there today, so accept the same roles.
  const auth = await requireAny(p.type === "CUSTOMER" ? "customers:view" : "suppliers:view");
  if (auth instanceof NextResponse) return auth;

  try {
    // Older screens sent payments by name only. Link them to the account they belong to.
    const links: { customerId?: string; supplierId?: string; purchaseOrderId?: string } = {};
    const byName = { businessId: auth.businessId, name: { equals: p.partyName.trim(), mode: "insensitive" as const } };
    if (p.type === "CUSTOMER") {
      const matches = await prisma.customer.findMany({ where: byName, select: { id: true }, take: 2 });
      if (matches.length === 1) links.customerId = matches[0].id;
    } else {
      const matches = await prisma.supplier.findMany({ where: byName, select: { id: true }, take: 2 });
      if (matches.length === 1) {
        links.supplierId = matches[0].id;
        if (p.reference) {
          const order = await prisma.purchaseOrder.findFirst({
            where: { businessId: auth.businessId, supplierId: matches[0].id, number: p.reference },
            select: { id: true },
          });
          if (order) links.purchaseOrderId = order.id;
        }
      }
    }

    await prisma.accountPayment.create({
      data: {
        id: p.id,
        businessId: auth.businessId,
        recordedById: auth.sub,
        type: p.type,
        partyName: p.partyName,
        reference: p.reference || null,
        method: p.method || null,
        amount: round2(p.amount),
        createdAt: recordedAt(p.createdAt),
        ...links,
      },
    });
    return NextResponse.json({ id: p.id }, { status: 201 });
  } catch (e) {
    if (errorCode(e) === "P2002") return NextResponse.json({ id: p.id }); // already saved
    return dbFail(e);
  }
}
