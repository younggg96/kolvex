import { NextRequest, NextResponse } from "next/server";
import { BACKEND_API_V1 } from "@/lib/config/backend";
import { FRED_MARKET_SERIES } from "@/lib/marketObservations";

export const maxDuration = 30;

/** A fixed allowlist, independent of Yahoo quote and intraday-history semantics. */
export async function GET(request: NextRequest, { params }: { params: { series: string } }) {
  const series = params.series;
  if (!FRED_MARKET_SERIES.some((id) => id === series)) {
    return NextResponse.json(
      { error: "Unknown observation series" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    // FRED leaves requests from the Web host hanging, so the backend reads it (cached 6 hours).
    const response = await fetch(`${BACKEND_API_V1}/market/observations/${series}`, {
      next: { revalidate: 21600 },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
    });
    if (!response.ok) throw new Error("Observations unavailable");
    const { history } = await response.json();
    if (!Array.isArray(history) || !history.length) throw new Error("No observations");
    return NextResponse.json(
      {
        series,
        history,
        source: "FRED",
        sourceUrl: `https://fred.stlouisfed.org/series/${series}`,
      },
      {
        headers: { "Cache-Control": "public, s-maxage=21600, stale-while-revalidate=3600" },
      },
    );
  } catch {
    return NextResponse.json(
      { error: "Daily observations unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
