import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth";
import { dbFail, fail } from "@/lib/api";
import { allowTry, signedInOk } from "@/lib/login-limit";
import { setAuthCookie } from "@/lib/session";

const schema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

// A well-formed hash that no password matches.
const NOBODY = "$2a$10$" + "0".repeat(53);

/**
 * Check an email and password. The login itself is the httpOnly cookie; the
 * token is never sent in the response, so page scripts have nothing to steal.
 */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Enter your email and password.");
  const { email, password } = parsed.data;

  if (!allowTry(email)) return fail(429, "Too many wrong passwords. Wait a minute, then try again.");

  try {
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      include: { business: true },
    });
    // Always check a password, so the time taken doesn't reveal which emails exist.
    const right = await verifyPassword(password, user?.passwordHash ?? NOBODY);
    if (!user || !user.isActive || !right) {
      return fail(401, "Invalid email or password");
    }

    signedInOk(email);

    const res = NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        businessId: user.businessId,
        businessName: user.business.name,
      },
    });
    setAuthCookie(res, req, {
      sub: user.id,
      businessId: user.businessId,
      role: user.role,
      name: user.name,
      sv: user.sessionVersion,
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return res;
  } catch (e) {
    return dbFail(e);
  }
}
