import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, fail, requireAny } from "@/lib/api";
import { customerAccounts } from "@/lib/accounts-server";
import type { CustomerDetail } from "@/lib/accounts";

/** One customer with their payments and recorded purchases. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAny("customers:view");
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;

  try {
    const [customer] = await customerAccounts(auth.businessId, id);
    if (!customer) return fail(404, "That customer no longer exists.");

    const [payments, sales] = await Promise.all([
      prisma.accountPayment.findMany({
        where: { businessId: auth.businessId, customerId: id },
        orderBy: { createdAt: "desc" },
        include: { recordedBy: { select: { name: true } } },
      }),
      prisma.sale.findMany({
        where: { businessId: auth.businessId, customerId: id, status: { notIn: ["VOID", "SUSPENDED"] } },
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { items: { select: { quantity: true } } },
      }),
    ]);

    const body: CustomerDetail = {
      customer,
      payments: payments.map((p) => ({
        id: p.id,
        date: p.createdAt.toISOString(),
        amount: Number(p.amount),
        method: p.method,
        recordedBy: p.recordedBy.name,
      })),
      purchases: sales.map((s) => ({
        id: s.id,
        reference: s.reference,
        date: s.createdAt.toISOString(),
        items: s.items.reduce((a, i) => a + i.quantity, 0),
        total: Number(s.total),
      })),
    };
    return NextResponse.json(body);
  } catch (e) {
    return dbFail(e);
  }
}
