import { NextResponse } from "next/server";
import { z } from "zod";
import { MissingSecretError, type TokenPayload } from "@/lib/token";
import { can, type Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getAuth } from "@/lib/session";
import type { Role } from "@/types";

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** The signed-in user, otherwise the error response to return. */
export async function requireUser(): Promise<TokenPayload | NextResponse> {
  try {
    return (await getAuth()) ?? fail(401, "Your session has ended. Sign in again.");
  } catch (e) {
    return dbFail(e); // the database is unreachable: they are not signed out
  }
}

/** The signed-in user if they hold any of the permissions, otherwise the error response to return. */
export async function requireAny(...permissions: Permission[]): Promise<TokenPayload | NextResponse> {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  if (!permissions.some((p) => can(auth.role as Role, p))) {
    return fail(403, "Your role doesn't have access to this.");
  }
  return auth;
}

export function errorCode(e: unknown): string | undefined {
  return (e as { code?: string } | null)?.code;
}

/** Is the database answering at all? */
export async function databaseAnswers(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1 AS ok`;
    return true;
  } catch {
    return false;
  }
}

/** Turn a database error into a message that says what to do about it. */
export function dbFail(e: unknown) {
  console.error(e);
  if (e instanceof MissingSecretError) return fail(500, e.message);
  const err = e as { code?: string; name?: string; message?: string };
  // Missing table/column, or a Prisma client generated before the schema changed.
  const outdated =
    err.code === "P2021" ||
    err.code === "P2022" ||
    (err.code === "P2010" && /`(42P01|42703|42704)`/.test(err.message ?? "")) ||
    err.name === "PrismaClientValidationError" ||
    err instanceof TypeError;
  if (outdated) {
    return fail(503, "The database needs updating: run the newest SQL update from the database folder in pgAdmin, then npx prisma generate, and restart the app.");
  }
  if (err.code === "P2003") {
    return fail(401, "Your login no longer exists in the database. Sign out and sign in again.");
  }
  // The database answered, and said no. Never report that as a lost connection.
  if (/^P2/.test(err.code ?? "") && !["P2010", "P2024", "P2028", "P2037"].includes(err.code!)) {
    const reason = err.code === "P2020" || err.code === "P2000" ? "a figure or text in it is too large" : `error ${err.code}`;
    return fail(500, `The database refused this record: ${reason}.`);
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

const rangeQuery = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
  // Minutes ahead of UTC, so "a day" means the shop's day.
  tz: z.coerce.number().int().min(-840).max(840).default(0),
});

/**
 * The from/to range of a GET request. Opening the address with no dates (for
 * example straight in the browser) gives this month so far.
 */
export function readRange(req: Request): { from: Date; to: Date; tz: number } | NextResponse {
  const q = new URL(req.url).searchParams;
  const parsed = rangeQuery.safeParse({
    from: q.get("from") ?? undefined,
    to: q.get("to") ?? undefined,
    tz: q.get("tz") ?? undefined,
  });
  if (!q.has("from") && !q.has("to")) {
    const tz = parsed.success ? parsed.data.tz : 0;
    const local = new Date(Date.now() + tz * 60_000);
    const from = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - tz * 60_000);
    return { from, to: new Date(), tz };
  }
  if (!parsed.success) return fail(400, "Those dates couldn't be read. Pick the dates again.");
  const from = new Date(parsed.data.from);
  const to = new Date(parsed.data.to);
  if (to < from) return fail(400, "The end date is before the start date.");
  return { from, to, tz: parsed.data.tz };
}
