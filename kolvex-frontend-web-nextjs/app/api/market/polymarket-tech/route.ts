import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { BACKEND_API_URL } from "@/lib/config/backend";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
    const response = await fetch(`${BACKEND_API_URL}/api/v1/market/polymarket-tech`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(55000),
    });
    if (!response.ok)
      return NextResponse.json(
        { error: "Polymarket unavailable" },
        { status: response.status === 401 ? 401 : 503, headers },
      );
    const data = await response.json();
    if (
      !Array.isArray(data?.markets) ||
      !["ready", "stale", "unavailable", "pending", "partial"].includes(data?.status)
    )
      throw new Error("Invalid snapshot");
    return NextResponse.json(data, { headers });
  } catch {
    return NextResponse.json({ error: "Polymarket unavailable" }, { status: 503, headers });
  }
}
