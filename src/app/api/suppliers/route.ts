import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, fail, requireAny } from "@/lib/api";
import { supplierData, supplierSchema, suppliersData } from "@/lib/accounts-server";

/** Every supplier with what we owe them, plus all purchase orders and payments. */
export async function GET() {
  const auth = await requireAny("suppliers:view");
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json(await suppliersData(auth.businessId));
  } catch (e) {
    return dbFail(e);
  }
}

export async function POST(req: Request) {
  const auth = await requireAny("suppliers:manage");
  if (auth instanceof NextResponse) return auth;
  const parsed = supplierSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid supplier");

  try {
    const clash = await prisma.supplier.findFirst({
      where: { businessId: auth.businessId, name: { equals: parsed.data.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (clash) return fail(409, `There's already a supplier called ${parsed.data.name}.`);
    const created = await prisma.supplier.create({ data: { businessId: auth.businessId, ...supplierData(parsed.data) } });
    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch (e) {
    return dbFail(e);
  }
}
