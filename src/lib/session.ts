import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AUTH_COOKIE, SESSION_SECONDS, signToken, verifyToken, type TokenPayload } from "@/lib/token";

/**
 * Who is making this request, according to the server.
 *
 * The signed cookie only says who they were when they signed in, so the user's
 * current record is read every time: a deactivated user, a changed role or a
 * reset password takes effect on the very next request. Throws if the database
 * can't be reached (that is not the same as being signed out).
 */
export async function getAuth(): Promise<TokenPayload | null> {
  const token = verifyToken((await cookies()).get(AUTH_COOKIE)?.value);
  if (!token) return null;
  const user = await prisma.user.findUnique({
    where: { id: token.sub },
    select: { id: true, name: true, role: true, businessId: true, isActive: true, sessionVersion: true },
  });
  if (!user || !user.isActive || user.sessionVersion !== (token.sv ?? 0)) return null;
  return { sub: user.id, businessId: user.businessId, role: user.role, name: user.name, sv: user.sessionVersion };
}

/** Browsers drop "secure" cookies on plain http, which is how a shop PC serves the others. */
const isHttps = (req: Request) =>
  (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol).split(",")[0].replace(":", "").trim() === "https";

export function setAuthCookie(res: NextResponse, req: Request, payload: TokenPayload) {
  res.cookies.set(AUTH_COOKIE, signToken(payload), {
    httpOnly: true, // page scripts can't read it
    sameSite: "lax", // other sites can't send it with their requests
    secure: isHttps(req),
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export function clearAuthCookie(res: NextResponse, req: Request) {
  res.cookies.set(AUTH_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: isHttps(req), path: "/", maxAge: 0 });
}

/** Roles allowed to create/edit/delete users and edit the business profile. */
export function canManageUsers(role?: string): boolean {
  return role === "SUPER_ADMIN" || role === "BUSINESS_OWNER";
}
