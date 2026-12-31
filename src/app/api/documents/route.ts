import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, errorCode, fail, requireAny } from "@/lib/api";
import {
  DOCUMENT_CATEGORIES, DOCUMENT_TYPES, MAX_DOCUMENT_BYTES, RECEIPT_ID, extOf, folderLimit, isSavedReceipt, uploadProblem, type DocumentList,
} from "@/lib/documents";
import { cleanName, inFolders, listSelect, toInfo } from "@/lib/documents-server";
import { saveMissingReceipts } from "@/lib/receipts-server";
import { termsOf } from "@/lib/search";
import { matchesSql } from "@/lib/search-server";

const NEWEST_RECEIPTS = 300;
const MOST_FOUND = 200;

/**
 * The documents this role may see, newest first. Contents are fetched one at a time.
 * With ?q= it looks through every saved receipt, for those too old to be in the list.
 */
export async function GET(req: Request) {
  const auth = await requireAny("documents:view");
  if (auth instanceof NextResponse) return auth;
  try {
    const mine = { businessId: auth.businessId, ...inFolders(auth.role) };
    const saved = { ...mine, id: { startsWith: RECEIPT_ID } };
    const newest = { orderBy: { createdAt: "desc" }, select: listSelect } as const;

    const q = new URL(req.url).searchParams.get("q")?.trim().slice(0, 100);
    if (q) {
      if (termsOf(q).length === 0) return NextResponse.json({ documents: [] });
      const only = folderLimit(auth.role);
      const ids = await prisma.$queryRaw<{ id: string }[]>`
        SELECT d."id" FROM "Document" d JOIN "User" u ON u."id" = d."uploadedById"
        WHERE d."businessId" = ${auth.businessId} AND d."id" LIKE ${`${RECEIPT_ID}%`}
          ${only ? Prisma.sql`AND d."category" IN (${Prisma.join([...only])})` : Prisma.empty}
          AND ${matchesSql(termsOf(q), 0, {
            text: [Prisma.sql`d."name"`, Prisma.sql`d."category"`, Prisma.sql`u."name"`],
            at: Prisma.sql`d."createdAt"`,
          })}
        ORDER BY d."createdAt" DESC LIMIT ${MOST_FOUND}`;
      const found = await prisma.document.findMany({ where: { id: { in: ids.map((d) => d.id) } }, ...newest });
      return NextResponse.json({ documents: found.map(toInfo) });
    }

    const preparing = await saveMissingReceipts(auth.businessId).catch((e) => {
      console.error(e);
      return false; // the list still opens
    });
    const [files, receipts, all] = await Promise.all([
      prisma.document.findMany({ where: { ...mine, NOT: { id: { startsWith: RECEIPT_ID } } }, ...newest }),
      prisma.document.findMany({ where: saved, ...newest, take: NEWEST_RECEIPTS }),
      prisma.document.aggregate({ where: saved, _count: { _all: true }, _sum: { size: true } }),
    ]);
    return NextResponse.json({
      documents: [...files, ...receipts].map(toInfo).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      receipts: { count: all._count._all, bytes: all._sum.size ?? 0 },
      preparing,
    } satisfies DocumentList);
  } catch (e) {
    return dbFail(e);
  }
}

/** Upload one file (multipart form: file, category, id). */
export async function POST(req: Request) {
  const auth = await requireAny("documents:manage");
  if (auth instanceof NextResponse) return auth;

  // Refuse oversized uploads before reading them into memory.
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_DOCUMENT_BYTES + 64 * 1024) return fail(413, "That file is larger than 10 MB.");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "The upload couldn't be read. Try again.");
  }
  const file = form.get("file");
  const id = String(form.get("id") ?? "");
  const category = String(form.get("category") ?? "Other");
  if (!(file instanceof File)) return fail(400, "No file was sent.");
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(id) || isSavedReceipt(id)) return fail(400, "Invalid upload.");
  if (!(DOCUMENT_CATEGORIES as readonly string[]).includes(category)) return fail(400, "Choose a folder.");

  const name = cleanName(file.name);
  if (!name) return fail(400, "The file needs a name.");
  const problem = uploadProblem(name, file.size);
  if (problem) return fail(file.size > MAX_DOCUMENT_BYTES ? 413 : 400, `${name}: ${problem}`);

  try {
    // Sent twice (a retry)? Keep the first copy.
    const existing = await prisma.document.findFirst({ where: { id, businessId: auth.businessId }, select: listSelect });
    if (existing) return NextResponse.json({ document: toInfo(existing) });

    const doc = await prisma.document.create({
      data: {
        id,
        businessId: auth.businessId,
        uploadedById: auth.sub,
        name,
        category,
        // Served as the type its extension says, never as what the browser claimed.
        mimeType: DOCUMENT_TYPES[extOf(name)],
        size: file.size,
        data: Buffer.from(await file.arrayBuffer()),
      },
      select: listSelect,
    });
    return NextResponse.json({ document: toInfo(doc) }, { status: 201 });
  } catch (e) {
    if (errorCode(e) === "P2002") return fail(409, "Invalid upload.");
    return dbFail(e);
  }
}
