import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, fail, requireAny } from "@/lib/api";
import { createOrder, orderSchema } from "@/lib/orders-server";
import { Refused } from "@/lib/refused";

// The id is made by the browser, so pressing twice (or a lost reply) saves once.
const schema = orderSchema.extend({ id: z.string().min(8).max(64) });

/** Place a purchase order, optionally received and part-paid on the spot. */
export async function POST(req: Request) {
  const auth = await requireAny("suppliers:manage");
  if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid purchase order");
  const { id, ...order } = parsed.data;

  try {
    const { created, ...body } = await prisma.$transaction((tx) => createOrder(tx, auth, id, order, new Date()));
    return NextResponse.json(body, { status: created ? 201 : 200 });
  } catch (e) {
    if (e instanceof Refused) return fail(400, e.message);
    return dbFail(e);
  }
}
