import { applyDirect } from "@/lib/sync-server";

/** Record one payment (see lib/sync-server.ts for the rules). */
export const POST = (req: Request) => applyDirect(req, "payment");
