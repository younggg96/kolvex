import { BACKEND_API_V1 } from "@/lib/config/backend";
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params: { ticker } }: { params: { ticker: string } }) {
  if (!/^[A-Z]{1,5}$/.test(ticker)) return new Response(null, { status: 404 });
  const res = await fetch(BACKEND_API_V1 + "/discovery/pe/" + ticker, {
    credentials: "omit",
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  return res?.ok ? Response.json(await res.json()) : new Response(null, { status: 503 });
}
