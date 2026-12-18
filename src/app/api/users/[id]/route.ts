import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { getAuth, canManageUsers } from "@/lib/session";

const ROLES = ["SUPER_ADMIN", "BUSINESS_OWNER", "MANAGER", "CASHIER", "ACCOUNTANT"] as const;
const safeSelect = {
  id: true, name: true, email: true, role: true,
  isActive: true, lastLoginAt: true, createdAt: true,
} as const;

const patchSchema = z.object({
  name: z.string().trim().min(1).optional(),
  email: z.string().trim().email().optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(6).optional(), // present only when resetting
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageUsers(auth.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid details" }, { status: 400 });

  // Target must belong to the caller's business.
  const target = await prisma.user.findFirst({ where: { id, businessId: auth.businessId } });
  if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });

  // Don't let someone lock themselves out.
  if (id === auth.sub && parsed.data.isActive === false) {
    return NextResponse.json({ error: "You can't deactivate your own account." }, { status: 400 });
  }

  const { password, email, ...rest } = parsed.data;
  const data: Record<string, unknown> = { ...rest };
  if (email) data.email = email.toLowerCase();
  if (password) data.passwordHash = await hashPassword(password);

  try {
    const user = await prisma.user.update({ where: { id }, data, select: safeSelect });
    return NextResponse.json({ user });
  } catch (e: unknown) {
    if (e && typeof e === "object" && "code" in e && (e as { code?: string }).code === "P2002") {
      return NextResponse.json({ error: "That email is already in use." }, { status: 409 });
    }
    return NextResponse.json({ error: "Could not update user." }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageUsers(auth.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  if (id === auth.sub) return NextResponse.json({ error: "You can't delete your own account." }, { status: 400 });

  const target = await prisma.user.findFirst({ where: { id, businessId: auth.businessId } });
  if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });

  await prisma.user.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}