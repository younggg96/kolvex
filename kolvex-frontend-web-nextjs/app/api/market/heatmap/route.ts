import { NextRequest, NextResponse } from "next/server";
import { heatmapGroup, heatmapQuery, isHeatmapOf } from "@/lib/heatmapGroups";
import { heatmapPeriod } from "@/lib/marketHeatmap";
import { BACKEND_API_URL } from "@/lib/config/backend";

export const maxDuration = 60;
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const period = heatmapPeriod(request.nextUrl.searchParams.get("period"));
  const group = heatmapGroup(request.nextUrl.searchParams.get("group"));
  try {
    const response = await fetch(
      `${BACKEND_API_URL}/api/v1/market/heatmap?${heatmapQuery(group, period)}`,
      {
        cache: "no-store",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(50_000)]),
      },
    );
    if (!response.ok) throw new Error("Heatmap unavailable");
    const data: unknown = await response.json();
    if (!isHeatmapOf(data, group, period)) throw new Error("Invalid heatmap response");
    return NextResponse.json(data, { headers });
  } catch {
    return NextResponse.json({ error: "Market heatmap unavailable" }, { status: 503, headers });
  }
}
