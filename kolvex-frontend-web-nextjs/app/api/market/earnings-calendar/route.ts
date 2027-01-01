import { NextResponse } from "next/server";
import { BACKEND_API_URL } from "@/lib/config/backend";
import { isEarningsCalendar } from "@/lib/earningsCalendar";

export const maxDuration = 60;
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const response = await fetch(`${BACKEND_API_URL}/api/v1/market/earnings-calendar`, {
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(50_000)]),
    });
    if (!response.ok) throw new Error("Earnings calendar unavailable");
    const data: unknown = await response.json();
    if (!isEarningsCalendar(data)) throw new Error("Invalid earnings calendar response");
    return NextResponse.json(data, { headers });
  } catch {
    return NextResponse.json({ error: "Earnings calendar unavailable" }, { status: 503, headers });
  }
}
