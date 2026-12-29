import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dbFail, fail, requireAny } from "@/lib/api";
import { DOCUMENT_CATEGORIES, PREVIEWABLE, extOf, isSavedReceipt } from "@/lib/documents";
import { cleanName, disposition, inFolders, listSelect, toInfo } from "@/lib/documents-server";

/**
 * The file itself. PDFs and images open in the browser (for the preview);
 * every other type, or ?download=1, is sent as a download.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAny("documents:view");
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;

  try {
    const doc = await prisma.document.findFirst({
      where: { id, businessId: auth.businessId, ...inFolders(auth.role) },
      select: { name: true, mimeType: true, data: true },
    });
    if (!doc) return fail(404, "That document no longer exists.");
    const download = new URL(req.url).searchParams.has("download");
    const inline = !download && PREVIEWABLE.has(doc.mimeType);
    return new NextResponse(new Uint8Array(doc.data), {
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Length": String(doc.data.length),
        "Content-Disposition": disposition(inline ? "inline" : "attachment", doc.name),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return dbFail(e);
  }
}

const KEPT = "The app saved this receipt as the shop's record, so it can't be changed or deleted.";

const patchSchema = z.object({
  name: z.string().max(200).optional(),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
});

/** Rename a document or move it to another folder. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAny("documents:manage");
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  if (isSavedReceipt(id)) return fail(403, KEPT);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Choose a folder from the list.");

  try {
    const doc = await prisma.document.findFirst({ where: { id, businessId: auth.businessId }, select: { name: true } });
    if (!doc) return fail(404, "That document no longer exists.");

    const data: { name?: string; category?: string } = {};
    if (parsed.data.name !== undefined) {
      let name = cleanName(parsed.data.name);
      if (!name) return fail(400, "Enter a name.");
      // Keep the file type: "Invoice" for "scan.pdf" becomes "Invoice.pdf".
      const ext = extOf(doc.name);
      if (ext && extOf(name) !== ext) name = `${name}.${ext}`;
      data.name = name.slice(0, 200);
    }
    if (parsed.data.category) data.category = parsed.data.category;

    const updated = await prisma.document.update({ where: { id }, data, select: listSelect });
    return NextResponse.json({ document: toInfo(updated) });
  } catch (e) {
    return dbFail(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAny("documents:manage");
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  if (isSavedReceipt(id)) return fail(403, KEPT);
  try {
    const { count } = await prisma.document.deleteMany({ where: { id, businessId: auth.businessId } });
    if (count === 0) return fail(404, "That document no longer exists.");
    return NextResponse.json({ id });
  } catch (e) {
    return dbFail(e);
  }
}
