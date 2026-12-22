import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, fail, requireAny, round2 } from "@/lib/api";
import { customerAccounts } from "@/lib/accounts-server";

/** All credit customers with what each owes, worked out from the database. */
export async function GET() {
  const auth = await requireAny("customers:view");
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ customers: await customerAccounts(auth.businessId) });
  } catch (e) {
    return dbFail(e);
  }
}

const schema = z.object({
  name: z.string().trim().min(1, "Enter the customer's name.").max(120),
  phone: z.string().trim().max(40).optional().default(""),
  email: z.union([z.literal(""), z.string().trim().email("That email address doesn't look right.").max(160)]).optional().default(""),
  openingBalance: z.number().min(0, "The opening balance can't be negative.").max(10_000_000).optional().default(0),
});

export async function POST(req: Request) {
  const auth = await requireAny("customers:manage");
  if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid customer");
  const c = parsed.data;

  try {
    const clash = await prisma.customer.findFirst({
      where: { businessId: auth.businessId, name: { equals: c.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (clash) return fail(409, `There's already a customer called ${c.name}.`);

    const created = await prisma.customer.create({
      data: {
        businessId: auth.businessId,
        name: c.name,
        phone: c.phone || null,
        email: c.email || null,
        openingBalance: round2(c.openingBalance),
      },
    });
    const [account] = await customerAccounts(auth.businessId, created.id);
    return NextResponse.json({ customer: account }, { status: 201 });
  } catch (e) {
    return dbFail(e);
  }
}
