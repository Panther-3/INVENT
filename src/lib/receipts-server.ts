// Keeps a PDF of every receipt in Documents, in the Receipts folder. Server-side only.
import type { Prisma } from "@prisma/client";
import type { Receipt } from "@/components/cart/receipt-modal";
import { customerEvents } from "@/lib/accounts-server";
import { statementOf, type StatementLine } from "@/lib/accounts";
import { round2 } from "@/lib/api";
import { RECEIPT_ID } from "@/lib/documents";
import { cleanName } from "@/lib/documents-server";
import { prisma } from "@/lib/prisma";
import { receiptDay, receiptPdf, receiptTime } from "@/lib/receipt-pdf";
import { onCredit } from "@/lib/sales";
import { PAYMENTS, paidOn } from "@/lib/sales-server";

type Db = Prisma.TransactionClient | typeof prisma;

const sum = (list: StatementLine[]) => round2(list.reduce((a, l) => a + l.amount, 0));
/** What had happened on an account by a moment, leaving out the record itself. */
const before = (events: (StatementLine & { id?: string })[], at: Date, id?: string) =>
  events.filter((e) => (!id || e.id !== id) && (e.date === null || e.date <= at.toISOString()));

async function save(
  db: Db,
  d: { id: string; businessId: string; userId: string; at: Date; name: string; currency: string; receipt: Receipt }
) {
  const data = receiptPdf(d.receipt, d.currency);
  // Each receipt has one fixed id, so it is stored once however often this runs.
  await db.document.createMany({
    data: [
      {
        id: RECEIPT_ID + d.id,
        businessId: d.businessId,
        uploadedById: d.userId,
        name: cleanName(`${d.name.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 180)}.pdf`),
        category: "Receipts",
        mimeType: "application/pdf",
        size: data.length,
        data: new Uint8Array(data),
        createdAt: d.at,
      },
    ],
    skipDuplicates: true,
  });
}

/** The receipt of a sale. `received` is the cash handed over, which only the till knows. */
export async function saveSaleReceipt(businessId: string, id: string, received?: number) {
  const s = await prisma.sale.findFirst({
    where: { id, businessId, status: "COMPLETED" },
    include: {
      business: { select: { name: true, currency: true } },
      cashier: { select: { name: true } },
      customer: { select: { name: true, phone: true } },
      items: { select: { name: true, quantity: true, unitPrice: true } },
      payments: PAYMENTS,
    },
  });
  if (!s) return;
  const { total, paid, method } = paidOn(s);
  const credit = onCredit(total, paid);
  const given = credit === 0 && received !== undefined && received > paid ? round2(received) : paid;
  const previous = s.customerId ? sum(before(await customerEvents(businessId, s.customerId), s.createdAt, s.id)) : 0;
  await save(prisma, {
    id: s.id,
    businessId,
    userId: s.cashierId,
    at: s.createdAt,
    name: s.customer ? `${s.reference} ${s.customer.name}` : s.reference,
    currency: s.business.currency,
    receipt: {
      title: "Sales Receipt",
      number: s.reference,
      dateTime: receiptTime(s.createdAt),
      business: s.business.name,
      cashier: s.cashier.name,
      method: paid > 0 ? method ?? undefined : credit > 0 ? "On credit" : undefined,
      customer: s.customer ? { name: s.customer.name, phone: s.customer.phone ?? undefined } : undefined,
      sale: {
        lines: s.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: Number(i.unitPrice) })),
        subtotal: Number(s.subtotal),
        discount: Number(s.discount),
        tax: Number(s.tax),
        total,
        received: given,
        change: round2(given - paid),
        onCredit: credit,
      },
      balance:
        s.customerId && (credit > 0 || previous !== 0) ? { previous, outstanding: round2(previous + credit) } : undefined,
    },
  });
}

/** The receipt of a payment a customer made towards what they owe. */
export async function savePaymentReceipt(businessId: string, id: string) {
  const p = await prisma.accountPayment.findFirst({
    where: { id, businessId, type: "CUSTOMER" },
    include: {
      business: { select: { name: true, currency: true } },
      recordedBy: { select: { name: true } },
      customer: { select: { name: true, phone: true } },
    },
  });
  if (!p) return;
  const amount = Number(p.amount);
  const number = `PAY-${p.id.slice(-6).toUpperCase()}`;
  const name = p.customer?.name ?? p.partyName;
  const previous = p.customerId ? sum(before(await customerEvents(businessId, p.customerId), p.createdAt, p.id)) : undefined;
  await save(prisma, {
    id: p.id,
    businessId,
    userId: p.recordedById,
    at: p.createdAt,
    name: `${number} ${name} ${receiptDay(p.createdAt)}`,
    currency: p.business.currency,
    receipt: {
      title: "Payment Receipt",
      number,
      dateTime: receiptTime(p.createdAt),
      business: p.business.name,
      cashier: p.recordedBy.name,
      method: p.method ?? undefined,
      customer: { name, phone: p.customer?.phone ?? undefined },
      payment: { amount, previous },
      balance: previous === undefined ? undefined : { outstanding: round2(previous - amount) },
    },
  });
}

/** A receipt for what a customer owed at one moment, saved when somebody prints it. */
export async function saveBalanceReceipt(
  db: Db,
  s: { id: string; businessId: string; customerId: string; userId: string; userName: string; at: Date }
) {
  const [business, customer, events] = await Promise.all([
    db.business.findUniqueOrThrow({ where: { id: s.businessId }, select: { name: true, currency: true } }),
    db.customer.findUniqueOrThrow({ where: { id: s.customerId }, select: { name: true, phone: true } }),
    customerEvents(s.businessId, s.customerId, db),
  ]);
  const lines = before(events, s.at);
  await save(db, {
    id: s.id,
    businessId: s.businessId,
    userId: s.userId,
    at: s.at,
    name: `Balance ${customer.name} ${receiptDay(s.at)}`,
    currency: business.currency,
    receipt: {
      title: "Outstanding Balance",
      dateTime: receiptTime(s.at),
      business: business.name,
      cashier: s.userName,
      customer: { name: customer.name, phone: customer.phone ?? undefined },
      statement: statementOf(lines),
      balance: { outstanding: sum(lines) },
    },
  });
}

/** A receipt that can't be made must never fail the sale it belongs to; it is made later instead. */
export async function quietly(work: Promise<unknown>) {
  try {
    await work;
    return true;
  } catch (e) {
    console.error("Receipt not saved yet:", e);
    return false;
  }
}

const BATCH = 200;
const BUDGET = 1_500; // ms, so opening Documents never waits long
const running = new Map<string, Promise<boolean>>();

/**
 * Make the receipts that don't exist yet: sales from before receipts were kept,
 * and any that couldn't be made at the time. Resolves true while more are left.
 */
export function saveMissingReceipts(businessId: string): Promise<boolean> {
  const now = running.get(businessId);
  if (now) return now;
  const work = (async () => {
    const missing = await prisma.$queryRaw<{ id: string; sale: boolean }[]>`
      SELECT * FROM (
        SELECT s."id", true AS sale, s."createdAt" AS at FROM "Sale" s
        WHERE s."businessId" = ${businessId} AND s."status" = 'COMPLETED'
        UNION ALL
        SELECT p."id", false, p."createdAt" FROM "AccountPayment" p
        WHERE p."businessId" = ${businessId} AND p."type" = 'CUSTOMER'
      ) r
      WHERE NOT EXISTS (SELECT 1 FROM "Document" d WHERE d."id" = ${RECEIPT_ID}::text || r."id")
      ORDER BY r.at DESC LIMIT ${BATCH}`;
    const until = Date.now() + BUDGET;
    let made = 0;
    let tried = 0;
    for (const m of missing) {
      if (Date.now() > until) break;
      tried++;
      if (await quietly(m.sale ? saveSaleReceipt(businessId, m.id) : savePaymentReceipt(businessId, m.id))) made++;
    }
    return made > 0 && (tried < missing.length || missing.length === BATCH);
  })().finally(() => running.delete(businessId));
  running.set(businessId, work);
  return work;
}
