import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, requireUser } from "@/lib/api";
import { clearAuthCookie, setAuthCookie } from "@/lib/session";
import { AUTH_COOKIE, verifyToken } from "@/lib/token";

/** The signed-in user as the server knows them now. The app shows this, not what the browser remembers. */
export async function GET(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) {
    if (auth.status === 401) clearAuthCookie(auth, req);
    return auth;
  }
  try {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: auth.sub },
      select: {
        id: true, name: true, email: true, role: true, businessId: true,
        business: { select: { name: true } },
      },
    });
    const { business, ...rest } = user;
    const res = NextResponse.json({ user: { ...rest, businessName: business.name } });
    // Refresh the cookie when the role changed (the page gate reads it) and once
    // a day, so someone who uses the app daily isn't signed out mid-shift.
    const token = verifyToken((await cookies()).get(AUTH_COOKIE)?.value);
    if (token && (token.role !== auth.role || Date.now() / 1000 - token.iat > 86_400)) setAuthCookie(res, req, auth);
    return res;
  } catch (e) {
    return dbFail(e);
  }
}
