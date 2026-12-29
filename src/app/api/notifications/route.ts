import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { folderLimit } from "@/lib/documents";
import { errorCode, recordedAt, requireUser } from "@/lib/api";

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
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const folders = folderLimit(auth.role);
  try {
    const items = await prisma.notification.findMany({
      where: {
        businessId: auth.businessId,
        // News about a document names the file, so it follows the same limit as the file.
        ...(folders && {
          OR: [{ type: { not: "document" } }, ...folders.map((f) => ({ type: "document", body: { endsWith: `· ${f}` } }))],
        }),
      },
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
  // Made on the device, so one that is sent twice after a lost reply is stored once.
  id: z.string().regex(/^[a-f0-9]{32}$/).optional(),
  createdAt: z.string().datetime().optional(), // when it happened, if it had to wait for a connection
  type: z.string().min(1).max(40),
  title: z.string().min(1).max(200),
  body: z.string().max(500).optional(),
  href: z.string().max(200).optional(),
});

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const json = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  try {
    const notification = await prisma.notification.create({
      data: {
        id: parsed.data.id,
        createdAt: parsed.data.createdAt ? recordedAt(parsed.data.createdAt) : undefined,
        businessId: auth.businessId,
        type: parsed.data.type,
        title: parsed.data.title,
        body: parsed.data.body ?? null,
        href: parsed.data.href ?? null,
      },
      select: { id: true, type: true, title: true, body: true, href: true, createdAt: true },
    });
    return NextResponse.json({ notification }, { status: 201 });
  } catch (e) {
    if (errorCode(e) === "P2002") return NextResponse.json({ duplicate: true });
    return NextResponse.json({ error: "Database unavailable" }, { status: 501 });
  }
}