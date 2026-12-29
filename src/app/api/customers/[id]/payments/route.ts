import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, errorCode, fail, requireAny, round2 } from "@/lib/api";
import { customerAccounts, lockCustomer } from "@/lib/accounts-server";
import { quietly, savePaymentReceipt } from "@/lib/receipts-server";
import { Refused } from "@/lib/refused";

const schema = z.object({
  id: z.string().min(8).max(64), // made by the browser, so pressing twice saves once
  amount: z.number().positive("Enter an amount above zero."),
  method: z.string().max(40).optional(),
});

/**
 * A customer paying towards what they owe. The balance is checked inside a
 * locked transaction, so two users taking payments at the same moment can't
 * both use the same debt.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAny("customers:view");
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid payment");
  const p = parsed.data;

  try {
    const existing = await prisma.accountPayment.findFirst({ where: { id: p.id, businessId: auth.businessId } });
    if (existing) {
      const [customer] = await customerAccounts(auth.businessId, id);
      return NextResponse.json({ applied: Number(existing.amount), customer });
    }

    const applied = await prisma.$transaction(async (tx) => {
      if (!(await lockCustomer(tx, auth.businessId, id))) throw new Refused("That customer no longer exists.");
      const [account] = await customerAccounts(auth.businessId, id, tx);
      if (account.creditBalance <= 0) throw new Refused(`${account.name} has nothing left to pay.`);
      // A payment can't be more than what's owed.
      const amount = round2(Math.min(p.amount, account.creditBalance));
      await tx.accountPayment.create({
        data: {
          id: p.id,
          businessId: auth.businessId,
          recordedById: auth.sub,
          type: "CUSTOMER",
          partyName: account.name,
          customerId: id,
          method: p.method || null,
          amount,
        },
      });
      return amount;
    });
    await quietly(savePaymentReceipt(auth.businessId, p.id));

    const [customer] = await customerAccounts(auth.businessId, id);
    return NextResponse.json({ applied, customer }, { status: 201 });
  } catch (e) {
    if (e instanceof Refused) return fail(409, e.message);
    if (errorCode(e) === "P2002") return fail(409, "This payment was already recorded.");
    return dbFail(e);
  }
}
