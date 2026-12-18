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

// GET /api/users — everyone signed in may view their business's team.
export async function GET() {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const users = await prisma.user.findMany({
    where: { businessId: auth.businessId },
    select: safeSelect,
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ users });
}

const createSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().trim().email(),
  password: z.string().min(6),
  role: z.enum(ROLES),
});

// POST /api/users — owner/admin creates a login for a teammate.
export async function POST(req: Request) {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageUsers(auth.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid details", issues: parsed.error.flatten() }, { status: 400 });
  }
  const { name, email, password, role } = parsed.data;

  try {
    const user = await prisma.user.create({
      data: {
        businessId: auth.businessId,
        name,
        email: email.toLowerCase(),
        passwordHash: await hashPassword(password),
        role,
      },
      select: safeSelect,
    });
    return NextResponse.json({ user }, { status: 201 });
  } catch (e: unknown) {
    if (e && typeof e === "object" && "code" in e && (e as { code?: string }).code === "P2002") {
      return NextResponse.json({ error: "That email is already in use." }, { status: 409 });
    }
    return NextResponse.json({ error: "Could not create user." }, { status: 500 });
  }
}