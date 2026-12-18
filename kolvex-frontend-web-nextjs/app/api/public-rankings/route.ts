import { getRankings } from "@/lib/publicContent";
export const dynamic = "force-dynamic";
export async function GET() {
  const data = await getRankings().catch(() => null);
  return data
    ? Response.json(data)
    : new Response(null, { status: 503, headers: { "Retry-After": "20" } });
}
