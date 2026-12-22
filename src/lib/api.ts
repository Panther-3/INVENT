import { NextResponse } from "next/server";
import type { TokenPayload } from "@/lib/auth";
import { can, type Permission } from "@/lib/permissions";
import { getAuth } from "@/lib/session";
import type { Role } from "@/types";

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** The signed-in user if they hold any of the permissions, otherwise the error response to return. */
export async function requireAny(...permissions: Permission[]): Promise<TokenPayload | NextResponse> {
  const auth = await getAuth();
  if (!auth) return fail(401, "Your session isn't connected to the database. Sign out and sign in again.");
  if (!permissions.some((p) => can(auth.role as Role, p))) {
    return fail(403, "Your role doesn't have access to this.");
  }
  return auth;
}

export function errorCode(e: unknown): string | undefined {
  return (e as { code?: string } | null)?.code;
}

/** Turn a database error into a message that says what to do about it. */
export function dbFail(e: unknown) {
  console.error(e);
  const err = e as { code?: string; name?: string; message?: string };
  // Missing table/column, or a Prisma client generated before the schema changed.
  const outdated =
    err.code === "P2021" ||
    err.code === "P2022" ||
    (err.code === "P2010" && /`(42P01|42703|42704)`/.test(err.message ?? "")) ||
    err.name === "PrismaClientValidationError" ||
    err instanceof TypeError;
  if (outdated) {
    return fail(503, "The database needs updating: run database/002-finance.sql in pgAdmin, then npx prisma generate, and restart the app.");
  }
  if (err.code === "P2003") {
    return fail(401, "Your login no longer exists in the database. Sign out and sign in again.");
  }
  return fail(503, "Can't reach the database. Check that PostgreSQL is running.");
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Devices can hold a record while offline, so keep their time, but never accept the future. */
export function recordedAt(iso: string): Date {
  const now = new Date();
  const d = new Date(iso);
  return d > now ? now : d;
}
