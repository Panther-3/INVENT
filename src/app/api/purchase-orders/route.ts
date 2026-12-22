import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, fail, requireAny, round2 } from "@/lib/api";
import { asDate, receiveLines } from "@/lib/accounts-server";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dates must be YYYY-MM-DD.");

const schema = z.object({
  id: z.string().min(8).max(64), // made by the browser, so pressing twice saves once
  supplierId: z.string().min(1, "Choose a supplier."),
  date: ymd,
  expectedDate: ymd.optional(),
  reference: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(500).optional(),
  received: z.boolean(),
  lines: z
    .array(
      z.object({
        productId: z.string().max(64).optional(),
        name: z.string().trim().min(1).max(200),
        quantity: z.number().int("Quantities must be whole numbers.").positive("Every quantity must be above 0."),
        unitCost: z.number().min(0, "Unit costs can't be negative."),
      })
    )
    .min(1, "Add at least one product.")
    .max(200),
  paidNow: z.object({ amount: z.number().positive(), method: z.string().max(40).optional() }).optional(),
});

class Refused extends Error {}

/** Place a purchase order, optionally received and part-paid on the spot. */
export async function POST(req: Request) {
  const auth = await requireAny("suppliers:manage");
  if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid purchase order");
  const o = parsed.data;

  const lines = o.lines.map((l) => ({ ...l, unitCost: round2(l.unitCost) }));
  const total = round2(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
  if (total <= 0) return fail(400, "The order total must be above zero.");
  // Allow a day's slack for time zones.
  const latest = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  if (o.date > latest) return fail(400, "The order date can't be in the future.");
  if (!o.received && o.expectedDate && o.expectedDate < o.date) return fail(400, "Expected delivery is before the order date.");
  const paid = o.paidNow ? round2(o.paidNow.amount) : 0;
  if (paid > total) return fail(400, "Paid now is more than the order total.");

  try {
    const existing = await prisma.purchaseOrder.findUnique({ where: { id: o.id }, select: { id: true, number: true } });
    if (existing) return NextResponse.json(existing);

    const supplier = await prisma.supplier.findFirst({ where: { id: o.supplierId, businessId: auth.businessId } });
    if (!supplier) return fail(404, "That supplier no longer exists.");

    const order = await prisma.$transaction(async (tx) => {
      // One order number at a time per business: PO-1001, PO-1002, …
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"po:" + auth.businessId}))::text`;
      const numbers = await tx.purchaseOrder.findMany({ where: { businessId: auth.businessId }, select: { number: true } });
      const max = numbers.reduce((m, x) => Math.max(m, Number(/^PO-(\d+)$/.exec(x.number)?.[1] ?? 0)), 1000);
      const number = `PO-${max + 1}`;

      const created = await tx.purchaseOrder.create({
        data: {
          id: o.id,
          businessId: auth.businessId,
          supplierId: supplier.id,
          number,
          status: o.received ? "RECEIVED" : "ORDERED",
          orderDate: asDate(o.date),
          receivedDate: o.received ? asDate(o.date) : null,
          expectedDate: !o.received && o.expectedDate ? asDate(o.expectedDate) : null,
          reference: o.reference || null,
          notes: o.notes || null,
          lines,
          total,
          createdById: auth.sub,
        },
      });
      if (o.received) await receiveLines(tx, auth, created);
      if (paid > 0) {
        await tx.accountPayment.create({
          data: {
            businessId: auth.businessId,
            recordedById: auth.sub,
            type: "SUPPLIER",
            partyName: supplier.name,
            reference: number,
            method: o.paidNow?.method || null,
            amount: paid,
            supplierId: supplier.id,
            purchaseOrderId: created.id,
          },
        });
      }
      return created;
    });

    return NextResponse.json({ id: order.id, number: order.number, total }, { status: 201 });
  } catch (e) {
    if (e instanceof Refused) return fail(409, e.message);
    return dbFail(e);
  }
}
