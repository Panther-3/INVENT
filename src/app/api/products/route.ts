import { NextResponse } from "next/server";
import { dbFail, requireAny } from "@/lib/api";
import { serverProducts } from "@/lib/sync-server";

/** Every product with its current price and stock. Changes are made through /api/sync. */
export async function GET() {
  const auth = await requireAny("inventory:view", "pos:use");
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ businessId: auth.businessId, products: await serverProducts(auth.businessId) });
  } catch (e) {
    return dbFail(e);
  }
}
