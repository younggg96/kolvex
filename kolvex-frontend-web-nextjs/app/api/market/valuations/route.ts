import { NextRequest, NextResponse } from "next/server";
import { BACKEND_API_URL } from "@/lib/config/backend";
import { VALUATION_BATCH, VALUATION_SYMBOL, isValuationResponse } from "@/lib/holdingValuation";

export const maxDuration = 30;
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const symbols = [
    ...new Set(
      (request.nextUrl.searchParams.get("symbols") ?? "")
        .split(",")
        .map((symbol) => symbol.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
  if (
    !symbols.length ||
    symbols.length > VALUATION_BATCH ||
    symbols.some((symbol) => !VALUATION_SYMBOL.test(symbol))
  )
    return NextResponse.json({ error: "Invalid symbols" }, { status: 400, headers });
  try {
    const response = await fetch(
      `${BACKEND_API_URL}/api/v1/market/valuations?symbols=${encodeURIComponent(symbols.join(","))}`,
      {
        cache: "no-store",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(28_000)]),
      },
    );
    if (!response.ok) throw new Error("Valuations unavailable");
    const data: unknown = await response.json();
    if (!isValuationResponse(data)) throw new Error("Invalid valuation response");
    return NextResponse.json(data, { headers });
  } catch {
    return NextResponse.json({ error: "Valuations unavailable" }, { status: 503, headers });
  }
}
