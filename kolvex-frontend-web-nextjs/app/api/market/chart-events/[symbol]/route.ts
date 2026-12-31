import { NextRequest, NextResponse } from "next/server";
import { hasChartEvents, isChartEvents } from "@/lib/chart/events";
import { BACKEND_API_URL } from "@/lib/config/backend";

export async function GET(request: NextRequest, { params }: { params: { symbol: string } }) {
  const symbol = params.symbol.toUpperCase();
  if (!hasChartEvents(symbol))
    return NextResponse.json({ error: "Invalid symbol" }, { status: 400 });
  try {
    const response = await fetch(
      `${BACKEND_API_URL}/api/v1/market/chart-events/${encodeURIComponent(symbol)}`,
      { cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]) },
    );
    const data: unknown = response.ok ? await response.json() : null;
    if (!isChartEvents(data, symbol)) throw new Error("Invalid chart events response");
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { error: "Chart events unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
