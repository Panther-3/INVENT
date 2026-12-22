import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseAnswers, dbFail, fail, requireUser } from "@/lib/api";
import { MAX_OPS, type SyncResponse, type SyncResult } from "@/lib/sync";
import { applyOperation, opSchema, serverProducts } from "@/lib/sync-server";

const schema = z.object({ operations: z.array(z.unknown()).min(1).max(MAX_OPS) });

/**
 * Changes made on a device, oldest first. Each is checked and applied on its
 * own, so one bad record never holds up the rest.
 */
export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Invalid sync request");

  const results: SyncResult[] = [];
  const touched = new Set<string>();
  for (const raw of parsed.data.operations) {
    const op = opSchema.safeParse(raw);
    if (!op.success) {
      const id = (raw as { id?: unknown } | null)?.id;
      results.push({ id: typeof id === "string" ? id : "", status: "rejected", error: "This record can't be read." });
      continue;
    }
    try {
      results.push(await applyOperation(auth, op.data, touched));
    } catch (e) {
      const failed = dbFail(e);
      if (await databaseAnswers()) {
        // Only this record is the problem. The device keeps it, with the reason,
        // and the records after it still go through.
        const { error } = (await failed.json()) as { error: string };
        results.push({ id: op.data.id, status: "failed", error });
        continue;
      }
      // The database stopped answering. What was saved is reported as saved; the
      // device keeps the rest and sends it again.
      if (results.length === 0) return failed;
      break;
    }
  }

  const products = await serverProducts(auth.businessId, [...touched]).catch(() => []);
  return NextResponse.json({ results, products } satisfies SyncResponse);
}
