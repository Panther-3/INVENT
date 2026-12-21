import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Sends anyone without the auth cookie to /login. It intentionally does NOT
// redirect away from /login — a stale cookie there could otherwise bounce the
// user into a loop and lock them out. Full verification happens in the API
// routes and the client guard.
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasToken = Boolean(req.cookies.get("bf_token")?.value);

  if (!hasToken && pathname !== "/login") {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|manifest.json|icons|sw.js|.*\\..*).*)"],
};