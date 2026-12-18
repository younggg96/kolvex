import { BACKEND_API_V1 } from "@/lib/config/backend";
export async function POST(req: Request) {
  if (
    req.headers.get("sec-fetch-site") !== "same-origin" ||
    !req.headers.get("content-type")?.startsWith("application/json") ||
    Number(req.headers.get("content-length")) > 512
  )
    return new Response(null, { status: 400 });
  const body = await req.text();
  if (body.length > 512) return new Response(null, { status: 400 });
  const result = await fetch(BACKEND_API_V1 + "/growth/event", {
    method: "POST",
    body,
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(3000),
  }).catch(() => null);
  return new Response(null, { status: result?.status ?? 503 });
}
