import { BACKEND_API_V1 } from "@/lib/config/backend";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const JOBS = new Set(["x", "x-sentiment", "xhs", "fear-greed", "youtube", "options"]);

/** POST → start one automation job now. Admin rights are checked by the backend. */
export async function POST(_request: Request, { params }: { params: { job: string } }) {
  if (!JOBS.has(params.job))
    return Response.json({ detail: "unknown_job" }, { status: 404, headers });
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token)
      return Response.json({ detail: "unauthorized" }, { status: 401, headers });

    const upstream = await fetch(`${BACKEND_API_V1}/admin/automation-runs/${params.job}/run`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const data = await upstream.json().catch(() => ({}));
    const detail = typeof data?.detail === "string" ? data.detail : undefined;
    return Response.json(upstream.ok ? data : { detail }, { status: upstream.status, headers });
  } catch {
    return Response.json({ detail: "unavailable" }, { status: 503, headers });
  }
}
