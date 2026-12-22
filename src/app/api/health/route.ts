import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ status: "ok", service: "canadas-ventures-erp", time: new Date().toISOString() });
}
