import { proxyLlmUsage } from "@/lib/server/llmUsageProxy";

export const dynamic = "force-dynamic";

export const GET = (request: Request) => proxyLlmUsage(request, "/events");
