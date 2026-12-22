import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, errorCode, fail, recordedAt, requireAny, round2 } from "@/lib/api";
import { EXPENSE_CATEGORIES } from "@/lib/finance";

const schema = z.object({
  id: z.string().min(8).max(64),
  createdAt: z.string().datetime(),
  category: z.enum(EXPENSE_CATEGORIES),
  description: z.string().trim().min(1).max(300),
  method: z.string().max(40),
  amount: z.number().positive(),
});

export async function POST(req: Request) {
  const auth = await requireAny("finance:manage");
  if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Invalid expense");
  const { id, createdAt, category, description, method, amount } = parsed.data;

  try {
    await prisma.expense.create({
      data: {
        id,
        businessId: auth.businessId,
        recordedById: auth.sub,
        category,
        description,
        method,
        amount: round2(amount),
        incurredAt: recordedAt(createdAt),
      },
    });
    return NextResponse.json({ id }, { status: 201 });
  } catch (e) {
    if (errorCode(e) === "P2002") return NextResponse.json({ id }); // already saved
    return dbFail(e);
  }
}
