import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dbFail, errorCode, fail, requireAny } from "@/lib/api";
import { DOCUMENT_CATEGORIES, DOCUMENT_TYPES, MAX_DOCUMENT_BYTES, extOf, uploadProblem } from "@/lib/documents";
import { cleanName, listSelect, toInfo } from "@/lib/documents-server";

/** Every document of the business, newest first. Contents are fetched one at a time. */
export async function GET() {
  const auth = await requireAny("documents:view");
  if (auth instanceof NextResponse) return auth;
  try {
    const docs = await prisma.document.findMany({
      where: { businessId: auth.businessId },
      orderBy: { createdAt: "desc" },
      select: listSelect,
    });
    return NextResponse.json({ documents: docs.map(toInfo) });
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
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) return fail(400, "Invalid upload.");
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
