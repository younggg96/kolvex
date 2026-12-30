import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { BACKEND_API_URL } from "@/lib/config/backend";

export const dynamic = "force-dynamic";

type RouteParams = { params: Promise<{ path: string[] }> };

function buildBackendUrl(path: string[], searchParams: string) {
  const pathString = path.join("/");
  return `${BACKEND_API_URL}/api/v1/youtube-opinions/${pathString}${
    searchParams ? `?${searchParams}` : ""
  }`;
}

async function getAccessToken(): Promise<string | null> {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token ?? null;
  } catch {
    return null;
  }
}

function isCreatorWrite(path: string[]) {
  return path.length === 2 && path[0] === "creators";
}

function isOpinionWrite(path: string[]) {
  return path.length === 2 && path[0] === "opinions";
}

async function proxyJson(
  request: NextRequest,
  path: string[],
  method: "GET" | "POST" | "PATCH" | "DELETE",
  requireAuth: boolean,
) {
  const publicRead =
    method === "GET" &&
    ((path.length === 1 &&
      ["dashboard", "videos", "coverage", "review", "activity", "digest"].includes(path[0])) ||
      (path.length === 2 && ["stocks", "themes"].includes(path[0])) ||
      (path.length === 2 && path[0] === "topics" && path[1] === "trending") ||
      (path.length === 3 && path[0] === "topics" && path[2] === "views") ||
      (path.length === 2 && path[0] === "review" && ["opinions", "creators"].includes(path[1])) ||
      (path.length === 3 && path[0] === "review" && path[1] === "creators") ||
      (path.length === 4 && path[0] === "creators" && path[2] === "videos") ||
      (path.length === 3 &&
        path[0] === "creators" &&
        ["profile", "latest-video", "review", "distillation"].includes(path[2])));
  const token = publicRead ? null : await getAccessToken();
  if (requireAuth && !token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(buildBackendUrl(path, request.nextUrl.searchParams.toString()), {
    method,
    headers,
    body: method !== "GET" && method !== "DELETE" ? await request.text() : undefined,
    cache: "no-store",
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return NextResponse.json(
      { error: data.detail || data.error || "Backend request failed" },
      { status: response.status },
    );
  }

  return NextResponse.json(data);
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { path } = await params;
  return proxyJson(request, path, "GET", false);
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const { path } = await params;
  return proxyJson(request, path, "POST", true);
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const { path } = await params;
  if (!isCreatorWrite(path) && !isOpinionWrite(path)) {
    return NextResponse.json({ error: "Unsupported path" }, { status: 400 });
  }
  return proxyJson(request, path, "PATCH", true);
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { path } = await params;
  if (!isCreatorWrite(path) && !isOpinionWrite(path)) {
    return NextResponse.json({ error: "Unsupported path" }, { status: 400 });
  }
  return proxyJson(request, path, "DELETE", true);
}
