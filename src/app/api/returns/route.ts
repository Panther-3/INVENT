import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, readRange, requireAny } from "@/lib/api";
import type { ReturnLine, ReturnRecord } from "@/lib/returns";
import { applyDirect } from "@/lib/sync-server";

/** Record one return (see lib/sync-server.ts for the rules). */
export const POST = (req: Request) => applyDirect(req, "return");

/** The shop's returns, whoever recorded them: in a date range, or for one receipt (?reference=). */
export async function GET(req: Request) {
  const auth = await requireAny("returns:use");
  if (auth instanceof NextResponse) return auth;
  const reference = new URL(req.url).searchParams.get("reference")?.trim();
  const range = reference ? null : readRange(req);
  if (range instanceof NextResponse) return range;

  try {
    const rows = await prisma.saleReturn.findMany({
      where: {
        businessId: auth.businessId,
        ...(range
          ? { createdAt: { gte: range.from, lte: range.to } }
          : { reference: { equals: reference, mode: "insensitive" as const } }),
      },
      orderBy: { createdAt: "desc" },
      include: { recordedBy: { select: { name: true } } },
    });
    const returns: ReturnRecord[] = rows.map((r) => ({
      id: r.id,
      at: r.createdAt.toISOString(),
      reference: r.reference,
      customer: r.customerName,
      method: r.method,
      recordedBy: r.recordedBy.name,
      refundTotal: Number(r.refundTotal),
      lines: (Array.isArray(r.items) ? (r.items as unknown as ReturnLine[]) : []).map((l) => ({
        name: l.name,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        reason: l.reason,
        restock: l.restock,
      })),
    }));
    return NextResponse.json({ returns });
  } catch (e) {
    return dbFail(e);
  }
}
