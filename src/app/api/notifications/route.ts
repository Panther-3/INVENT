import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuth } from "@/lib/session";

/**
 * Business-scoped notification feed.
 *
 * Notifications live in the database and are shared by every user of a
 * business, so an event raised by one user (e.g. a cashier completing a POS
 * sale) is seen by all of them. Per-user read/dismiss state is kept on the
 * client (localStorage) — see the notification center — because Notification.isRead
 * is a single global flag and we want each user to track their own view.
 */

export async function GET() {
  const auth = await getAuth();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const items = await prisma.notification.findMany({
      where: { businessId: auth.businessId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, type: true, title: true, body: true, href: true, createdAt: true },
    });
    return NextResponse.json({ notifications: items });
  } catch {
    // No database wired up yet — let the client fall back to local state.
    return NextResponse.json({ error: "Database unavailable" }, { status: 501 });
  }
}

const createSchema = z.object({
  type: z.string().min(1).max(40),
  title: z.string().min(1).max(200),
  body: z.string().max(500).optional(),
  href: z.string().max(200).optional(),
});

export async function POST(req: Request) {
  const auth = await getAuth();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const json = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  try {
    const notification = await prisma.notification.create({
      data: {
        businessId: auth.businessId,
        type: parsed.data.type,
        title: parsed.data.title,
        body: parsed.data.body ?? null,
        href: parsed.data.href ?? null,
      },
      select: { id: true, type: true, title: true, body: true, href: true, createdAt: true },
    });
    return NextResponse.json({ notification }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Database unavailable" }, { status: 501 });
  }
}