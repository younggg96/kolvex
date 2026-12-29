import { BACKEND_API_V1 } from "@/lib/config/backend";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

/** Forward a read of the admin model usage log with the caller's session. */
export async function proxyLlmUsage(request: Request, path: "" | "/events") {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return new Response(null, { status: 401, headers });

    const upstream = await fetch(
      `${BACKEND_API_V1}/admin/llm-usage${path}${new URL(request.url).search}`,
      {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      },
    );
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...headers, "Content-Type": "application/json" },
    });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
