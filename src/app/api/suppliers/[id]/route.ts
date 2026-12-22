import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, fail, requireAny } from "@/lib/api";
import { supplierData, supplierSchema } from "@/lib/accounts-server";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAny("suppliers:manage");
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = supplierSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid supplier");

  try {
    const clash = await prisma.supplier.findFirst({
      where: { businessId: auth.businessId, id: { not: id }, name: { equals: parsed.data.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (clash) return fail(409, `There's already a supplier called ${parsed.data.name}.`);
    const { count } = await prisma.supplier.updateMany({
      where: { id, businessId: auth.businessId },
      data: supplierData(parsed.data),
    });
    if (count === 0) return fail(404, "That supplier no longer exists.");
    return NextResponse.json({ id });
  } catch (e) {
    return dbFail(e);
  }
}

/** Only a supplier with no orders or payments can be deleted, so no history is ever lost. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAny("suppliers:manage");
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;

  try {
    const supplier = await prisma.supplier.findFirst({
      where: { id, businessId: auth.businessId },
      select: { name: true, _count: { select: { purchaseOrders: true, payments: true } } },
    });
    if (!supplier) return fail(404, "That supplier no longer exists.");
    if (supplier._count.purchaseOrders > 0 || supplier._count.payments > 0) {
      return fail(409, `${supplier.name} has orders or payments on record, so they can't be deleted.`);
    }
    await prisma.supplier.delete({ where: { id } });
    return NextResponse.json({ id });
  } catch (e) {
    return dbFail(e);
  }
}
