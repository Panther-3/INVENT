import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, requireAny } from "@/lib/api";
import type { CustomerPayment } from "@/lib/accounts";

/** The latest payments of all customers, kept on each device so they can be looked up offline. */
export async function GET() {
  const auth = await requireAny("customers:view");
  if (auth instanceof NextResponse) return auth;
  try {
    const rows = await prisma.accountPayment.findMany({
      where: { businessId: auth.businessId, type: "CUSTOMER", customerId: { not: null } },
      orderBy: { createdAt: "desc" },
      take: 500,
      include: { recordedBy: { select: { name: true } } },
    });
    const payments: (CustomerPayment & { customerId: string })[] = rows.map((p) => ({
      id: p.id,
      customerId: p.customerId!,
      date: p.createdAt.toISOString(),
      amount: Number(p.amount),
      method: p.method,
      recordedBy: p.recordedBy.name,
    }));
    return NextResponse.json({ payments });
  } catch (e) {
    return dbFail(e);
  }
}
