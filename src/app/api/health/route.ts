import { NextResponse } from "next/server";
import { getLatestMetaSnapshot } from "@/lib/db/repositories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const snap = getLatestMetaSnapshot();
  if (!snap) {
    return NextResponse.json({
      ok: false,
      meta: null,
      message: "No meta snapshot yet. Run: npm run build:meta",
    });
  }
  return NextResponse.json({
    ok: true,
    meta: {
      patch: snap.patch,
      version: snap.version,
      fetchedAt: snap.fetchedAt,
      ageHours: Math.round((Date.now() - snap.fetchedAt) / 3_600_000),
      coverage: snap.coverage,
    },
  });
}
