import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { canAccessPath } from "@/lib/permissions";
import { AUTH_COOKIE, verifyToken } from "@/lib/token";
import type { Role } from "@/types";

/**
 * Gate for every page. The login cookie's signature and expiry are checked here
 * on the server, before any page is sent, and the role must be allowed to open
 * that page. API routes aren't covered here: each one checks the user against
 * the database itself (see requireAny in lib/api.ts).
 *
 * /login is always reachable, even with a cookie, so nobody can get stuck.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/login") return NextResponse.next();

  const cookie = req.cookies.get(AUTH_COOKIE)?.value;
  let token: ReturnType<typeof verifyToken> = null;
  try {
    token = verifyToken(cookie);
  } catch (e) {
    console.error((e as Error).message); // no JWT_SECRET: nobody can be let in
  }

  if (!token) {
    const res = NextResponse.redirect(new URL("/login", req.url));
    if (cookie) res.cookies.delete(AUTH_COOKIE);
    return res;
  }
  if (!canAccessPath(token.role as Role, pathname)) {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }
  return NextResponse.next();
}

export const config = {
  runtime: "nodejs", // jsonwebtoken needs Node's crypto
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|manifest.json|icons|sw.js|.*\\..*).*)"],
};
