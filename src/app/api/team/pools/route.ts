import { NextResponse } from "next/server";
import { getPools } from "@/lib/db/repositories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ pools: getPools() });
}
