import { NextResponse } from "next/server";
import { clearAuthCookie } from "@/lib/session";

/** Page scripts can't remove an httpOnly cookie, so signing out has to happen here. */
export async function POST(req: Request) {
  const res = NextResponse.json({ ok: true });
  clearAuthCookie(res, req);
  return res;
}
