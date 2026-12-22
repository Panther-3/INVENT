import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, fail, requireAny } from "@/lib/api";
import { lockOrder, paidOnOrder, receiveOrder, receiveSchema } from "@/lib/orders-server";
import { Refused } from "@/lib/refused";

const schema = receiveSchema.extend({ action: z.literal("receive") });

/** Mark an order's goods as received and put them into stock. Only the first user to do so succeeds. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAny("suppliers:manage");
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Invalid request");

  try {
    const order = await prisma.$transaction((tx) => receiveOrder(tx, auth, id, parsed.data.date, new Date()));
    if (!order.received) return fail(409, `${order.number} has already been received.`);
    return NextResponse.json({ id, number: order.number });
  } catch (e) {
    if (e instanceof Refused) return fail(409, e.message);
    return dbFail(e);
  }
}

/** Cancel an order that hasn't arrived and has nothing paid on it. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAny("suppliers:manage");
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;

  try {
    const number = await prisma.$transaction(async (tx) => {
      if (!(await lockOrder(tx, auth.businessId, id))) throw new Refused("That order no longer exists.");
      const current = await tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
      if (current.status === "RECEIVED") throw new Refused(`${current.number} has already been received, so it can't be cancelled.`);
      if ((await paidOnOrder(tx, id)) > 0) throw new Refused(`${current.number} has payments on it, so it can't be cancelled.`);
      await tx.purchaseOrder.delete({ where: { id } });
      return current.number;
    });
    return NextResponse.json({ id, number });
  } catch (e) {
    if (e instanceof Refused) return fail(409, e.message);
    return dbFail(e);
  }
}
