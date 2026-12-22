import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, errorCode, fail, requireAny, round2 } from "@/lib/api";
import { lockOrder, paidOnOrder } from "@/lib/orders-server";
import { Refused } from "@/lib/refused";

const schema = z.object({
  id: z.string().min(8).max(64), // made by the browser, so pressing twice saves once
  amount: z.number().positive("Enter an amount above zero."),
  method: z.string().max(40).optional(),
});

/** Pay towards one purchase order. The remaining balance is checked under a lock. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAny("suppliers:view");
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid payment");
  const p = parsed.data;

  try {
    const existing = await prisma.accountPayment.findFirst({ where: { id: p.id, businessId: auth.businessId } });
    if (existing) return NextResponse.json({ applied: Number(existing.amount) });

    const applied = await prisma.$transaction(async (tx) => {
      if (!(await lockOrder(tx, auth.businessId, id))) throw new Refused("That order no longer exists.");
      const order = await tx.purchaseOrder.findUniqueOrThrow({ where: { id }, include: { supplier: true } });
      const remaining = round2(Number(order.total) - (await paidOnOrder(tx, id)));
      if (remaining <= 0) throw new Refused(`${order.number} is already paid in full.`);
      const amount = round2(Math.min(p.amount, remaining));
      await tx.accountPayment.create({
        data: {
          id: p.id,
          businessId: auth.businessId,
          recordedById: auth.sub,
          type: "SUPPLIER",
          partyName: order.supplier.name,
          reference: order.number,
          method: p.method || null,
          amount,
          supplierId: order.supplierId,
          purchaseOrderId: id,
        },
      });
      return amount;
    });
    return NextResponse.json({ applied }, { status: 201 });
  } catch (e) {
    if (e instanceof Refused) return fail(409, e.message);
    if (errorCode(e) === "P2002") return fail(409, "This payment was already recorded.");
    return dbFail(e);
  }
}
