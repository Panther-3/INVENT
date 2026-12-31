import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, requireUser } from "@/lib/api";
import { can } from "@/lib/permissions";
import type { ReturnLine } from "@/lib/returns";
import { PAYMENTS, paidOn } from "@/lib/sales-server";
import { termsOf, type SearchResults } from "@/lib/search";
import { foldSql, matchesSql } from "@/lib/search-server";
import type { Role } from "@/types";

const MOST = 30; // of each kind; the newest

/**
 * Search the shop's records of every date: sales, returns, payments, expenses
 * and logins. Each role gets only the kinds it can open in the app. Products,
 * customers, suppliers and documents are already on the device, which searches
 * those itself.
 */
export async function GET(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const role = auth.role as Role;
  const biz = auth.businessId;

  const params = new URL(req.url).searchParams;
  const asked = Number(params.get("tz") ?? 0); // minutes ahead of UTC
  const tz = Number.isInteger(asked) && Math.abs(asked) <= 840 ? asked : 0;
  const q = params.get("q")?.trim() ?? "";
  // The shop's date, whatever clock this server runs on.
  const here = new Date(Date.now() + tz * 60_000);
  const terms = termsOf(q, new Date(here.getUTCFullYear(), here.getUTCMonth(), here.getUTCDate()));
  const found: SearchResults = { sales: [], returns: [], payments: [], expenses: [], team: [] };
  if (q.length < 2 || terms.length === 0) return NextResponse.json(found);

  const ids = async (sql: Prisma.Sql) => (await prisma.$queryRaw<{ id: string }[]>(sql)).map((r) => r.id);
  const newest = { createdAt: "desc" } as const;

  async function sales() {
    const list = await ids(Prisma.sql`
      SELECT s."id" FROM "Sale" s
      JOIN "User" u ON u."id" = s."cashierId"
      LEFT JOIN "Customer" c ON c."id" = s."customerId"
      WHERE s."businessId" = ${biz} AND s."status" = 'COMPLETED' AND ${matchesSql(terms, tz, {
        text: [Prisma.sql`s."reference"`, Prisma.sql`c."name"`, Prisma.sql`u."name"`],
        phones: [Prisma.sql`c."phone"`],
        amounts: [Prisma.sql`s."total"`],
        at: Prisma.sql`s."createdAt"`,
        also: (pattern) => Prisma.sql`EXISTS (
          SELECT 1 FROM "SaleItem" i LEFT JOIN "Product" p ON p."id" = i."productId"
          WHERE i."saleId" = s."id" AND ${foldSql(Prisma.sql`concat_ws(' ', i."name", p."sku", p."barcode")`)} LIKE ${pattern})`,
      })}
      ORDER BY s."createdAt" DESC LIMIT ${MOST}`);
    if (list.length === 0) return;
    const rows = await prisma.sale.findMany({
      where: { id: { in: list } },
      orderBy: newest,
      include: {
        payments: PAYMENTS,
        items: { select: { name: true, quantity: true, unitPrice: true } },
        cashier: { select: { name: true } },
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
    found.sales = rows.map((s) => ({
      id: s.id, reference: s.reference, at: s.createdAt.toISOString(), cashier: s.cashier.name,
      customer: s.customer ? { id: s.customer.id, name: s.customer.name, phone: s.customer.phone ?? undefined } : null,
      subtotal: Number(s.subtotal), discount: Number(s.discount), tax: Number(s.tax), ...paidOn(s),
      lines: s.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: Number(i.unitPrice) })),
    }));
  }

  async function returns() {
    const list = await ids(Prisma.sql`
      SELECT r."id" FROM "SaleReturn" r JOIN "User" u ON u."id" = r."recordedById"
      WHERE r."businessId" = ${biz} AND ${matchesSql(terms, tz, {
        text: [Prisma.sql`'RET-' || right(r."id", 6)`, Prisma.sql`r."reference"`, Prisma.sql`r."customerName"`, Prisma.sql`r."method"`, Prisma.sql`u."name"`],
        amounts: [Prisma.sql`r."refundTotal"`],
        at: Prisma.sql`r."createdAt"`,
        also: (pattern) => Prisma.sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements(CASE jsonb_typeof(r."items") WHEN 'array' THEN r."items" ELSE '[]' END) i
          WHERE ${foldSql(Prisma.sql`concat_ws(' ', i ->> 'name', i ->> 'reason')`)} LIKE ${pattern})`,
      })}
      ORDER BY r."createdAt" DESC LIMIT ${MOST}`);
    if (list.length === 0) return;
    const rows = await prisma.saleReturn.findMany({
      where: { id: { in: list } }, orderBy: newest, include: { recordedBy: { select: { name: true } } },
    });
    found.returns = rows.map((r) => ({
      id: r.id, at: r.createdAt.toISOString(), reference: r.reference, customer: r.customerName, method: r.method,
      recordedBy: r.recordedBy.name, refundTotal: Number(r.refundTotal),
      lines: Array.isArray(r.items) ? (r.items as unknown as ReturnLine[]) : [],
    }));
  }

  /** What customers paid us and we paid suppliers, for roles that can open their accounts. */
  async function payments() {
    const types = [can(role, "customers:view") && "CUSTOMER", can(role, "suppliers:view") && "SUPPLIER"].filter(Boolean) as string[];
    if (types.length === 0) return;
    const list = await ids(Prisma.sql`
      SELECT p."id" FROM "AccountPayment" p JOIN "User" u ON u."id" = p."recordedById"
      WHERE p."businessId" = ${biz} AND p."type"::text IN (${Prisma.join(types)}) AND ${matchesSql(terms, tz, {
        text: [Prisma.sql`'PAY-' || right(p."id", 6)`, Prisma.sql`p."partyName"`, Prisma.sql`p."reference"`, Prisma.sql`p."method"`, Prisma.sql`'payment'`, Prisma.sql`u."name"`],
        amounts: [Prisma.sql`p."amount"`],
        at: Prisma.sql`p."createdAt"`,
      })}
      ORDER BY p."createdAt" DESC LIMIT ${MOST}`);
    if (list.length === 0) return;
    const rows = await prisma.accountPayment.findMany({
      where: { id: { in: list } }, orderBy: newest,
      include: { customer: { select: { name: true } }, supplier: { select: { name: true } } },
    });
    found.payments = rows.map((p) => ({
      id: p.id, at: p.createdAt.toISOString(), type: p.type, partyId: p.customerId ?? p.supplierId,
      party: p.customer?.name ?? p.supplier?.name ?? p.partyName, reference: p.reference, method: p.method, amount: Number(p.amount),
    }));
  }

  async function expenses() {
    const rows = await prisma.$queryRaw<{ id: string; at: Date; category: string; description: string; method: string | null; amount: number }[]>(Prisma.sql`
      SELECT e."id", e."incurredAt" AS at, e."category", coalesce(e."description", e."category") AS description, e."method", e."amount"::float8 AS amount
      FROM "Expense" e JOIN "User" u ON u."id" = e."recordedById"
      WHERE e."businessId" = ${biz} AND e."status" = 'PAID' AND ${matchesSql(terms, tz, {
        text: [Prisma.sql`e."category"`, Prisma.sql`e."description"`, Prisma.sql`e."method"`, Prisma.sql`'expense'`, Prisma.sql`u."name"`],
        amounts: [Prisma.sql`e."amount"`],
        at: Prisma.sql`e."incurredAt"`,
      })}
      ORDER BY e."incurredAt" DESC LIMIT ${MOST}`);
    found.expenses = rows.map((e) => ({ ...e, at: e.at.toISOString() }));
  }

  async function team() {
    const list = await ids(Prisma.sql`
      SELECT u."id" FROM "User" u WHERE u."businessId" = ${biz}
        AND ${matchesSql(terms, tz, { text: [Prisma.sql`u."name"`, Prisma.sql`u."email"`, Prisma.sql`replace(u."role"::text, '_', ' ')`] })}
      ORDER BY u."name" LIMIT ${MOST}`);
    found.team = await prisma.user.findMany({
      where: { id: { in: list } }, orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, role: true, isActive: true },
    });
  }

  try {
    await Promise.all([
      // Every role that sells, or opens reports, can already open the receipts.
      (can(role, "pos:use") || can(role, "reports:view")) && sales(),
      can(role, "returns:use") && returns(),
      payments(),
      can(role, "finance:view") && expenses(),
      can(role, "users:manage") && team(),
    ]);
    return NextResponse.json(found);
  } catch (e) {
    return dbFail(e);
  }
}
