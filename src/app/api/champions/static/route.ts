import { NextResponse } from "next/server";
import { getChampionData } from "@/lib/ddragon";

export const runtime = "nodejs";
// Revalidate the static champion data once a day (it only changes per patch).
export const revalidate = 86_400;

export async function GET() {
  try {
    const data = await getChampionData();
    return NextResponse.json(data);
  } catch (err) {
    console.error("[champions/static]", err);
    return NextResponse.json(
      { error: "Failed to load champion data from Data Dragon." },
      { status: 502 },
    );
  }
}
