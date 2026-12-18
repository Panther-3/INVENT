import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuth, canManageUsers } from "@/lib/session";

const select = {
  id: true, name: true, logoUrl: true, address: true,
  phone: true, email: true, taxId: true, currency: true,
} as const;

export async function GET() {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const business = await prisma.business.findUnique({ where: { id: auth.businessId }, select });
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });
  return NextResponse.json({ business });
}

const patchSchema = z.object({
  name: z.string().trim().min(1).optional(),
  logoUrl: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  email: z.string().trim().email().nullable().optional().or(z.literal("")),
  taxId: z.string().nullable().optional(),
  currency: z.string().trim().min(1).max(5).optional(),
});

export async function PATCH(req: Request) {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageUsers(auth.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid details" }, { status: 400 });

  const data = { ...parsed.data };
  if (data.email === "") data.email = null;

  const business = await prisma.business.update({
    where: { id: auth.businessId },
    data,
    select,
  });
  return NextResponse.json({ business });
}