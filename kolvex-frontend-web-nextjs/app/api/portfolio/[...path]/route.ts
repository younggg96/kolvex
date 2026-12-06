import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { BACKEND_API_URL } from "@/lib/config/backend";

type RouteParams = { params: Promise<{ path: string[] }> };

/**
 * Proxy request to backend Portfolio API
 */
async function proxyRequest(
  request: NextRequest,
  path: string,
  options: {
    method: "GET" | "POST" | "PUT" | "DELETE";
    requireAuth?: boolean;
    hasBody?: boolean;
  },
) {
  const { method, requireAuth = true, hasBody = false } = options;

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    // Add auth header if required
    if (requireAuth) {
      const supabase = await createServerSupabaseClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      headers["Authorization"] = `Bearer ${session.access_token}`;
    }

    // Build request options
    const fetchOptions: RequestInit = { method, headers };
    if (hasBody && method !== "GET") {
      fetchOptions.body = await request.text();
    }

    const response = await fetch(`${BACKEND_API_URL}/api/v1/portfolio${path}`, fetchOptions);

    if (response.status === 204) return new NextResponse(null, { status: 204 });
    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.detail || "Request failed" },
        { status: response.status },
      );
    }

    return NextResponse.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    console.error(`Portfolio API error [${path}]:`, error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * GET handler
 * - /api/portfolio/status -> GET /status
 * - /api/portfolio/holdings -> GET /holdings
 * - /api/portfolio/holdings/:userId -> GET /holdings/:userId (public, no auth)
 * - /api/portfolio/history -> GET /history (with period query param)
 * - /api/portfolio/history/status -> GET /history/status
 * - /api/portfolio/analysis/health -> GET /analysis/health
 * - /api/portfolio/analysis/runs -> GET /analysis/runs (saved analyses, newest first)
 * - /api/portfolio/analysis/runs/:id -> GET /analysis/runs/:id (one saved analysis)
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { path } = await params;
  const { searchParams } = new URL(request.url);

  // Route matching
  switch (path[0]) {
    case "status":
      return proxyRequest(request, "/status", { method: "GET" });

    case "holdings":
      if (path.length === 1) {
        // /api/portfolio/holdings - user's own holdings
        return proxyRequest(request, "/holdings", { method: "GET" });
      } else {
        // /api/portfolio/holdings/:userId - public holdings
        return proxyRequest(request, `/holdings/${path[1]}`, {
          method: "GET",
          requireAuth: false,
        });
      }

    case "privacy-settings":
      // /api/portfolio/privacy-settings - get privacy settings
      return proxyRequest(request, "/privacy-settings", { method: "GET" });

    case "history": {
      // /api/portfolio/history -> GET /history
      // /api/portfolio/history/status -> GET /history/status
      if (path[1] === "status") {
        return proxyRequest(request, "/history/status", { method: "GET" });
      }
      const period = searchParams.get("period") || "1M";
      if (path[1] === "estimated") {
        // /api/portfolio/history/estimated -> today's holdings valued at past closes
        return proxyRequest(request, `/history/estimated?period=${encodeURIComponent(period)}`, {
          method: "GET",
        });
      }
      return proxyRequest(request, `/history?period=${period}`, { method: "GET" });
    }

    case "community":
      // /api/portfolio/community -> GET /community (listed members, signed in)
      // /api/portfolio/community/membership -> GET /community/membership
      // /api/portfolio/community/members/:userId -> GET /community/members/:userId
      if (path.length === 1) return proxyRequest(request, "/community", { method: "GET" });
      if (path[1] === "membership" && path.length === 2) {
        return proxyRequest(request, "/community/membership", { method: "GET" });
      }
      if (path[1] === "members" && path.length === 3) {
        return proxyRequest(request, `/community/members/${encodeURIComponent(path[2])}`, {
          method: "GET",
        });
      }
      // /api/portfolio/community/comments/mine?scope=&before= -> GET /community/comments/mine
      // /api/portfolio/community/admin/comments?status=&q=&before= -> GET (admins only)
      if (
        (path[1] === "comments" && path[2] === "mine" && path.length === 3) ||
        (path[1] === "admin" && path[2] === "comments" && path.length === 3)
      ) {
        const query = new URLSearchParams();
        for (const key of ["scope", "status", "q", "before"]) {
          const value = request.nextUrl.searchParams.get(key);
          if (value) query.set(key, value);
        }
        const search = query.size ? `?${query.toString()}` : "";
        return proxyRequest(request, `/community/${path[1]}/${path[2]}${search}`, {
          method: "GET",
        });
      }
      // /api/portfolio/community/members/:userId/comments?before= -> GET .../comments
      if (path[1] === "members" && path[3] === "comments" && path.length === 4) {
        const before = request.nextUrl.searchParams.get("before");
        const query = before ? `?before=${encodeURIComponent(before)}` : "";
        return proxyRequest(
          request,
          `/community/members/${encodeURIComponent(path[2])}/comments${query}`,
          { method: "GET" },
        );
      }
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    case "analysis":
      // /api/portfolio/analysis/health -> GET /analysis/health
      if (path[1] === "health") {
        return proxyRequest(request, "/analysis/health", { method: "GET" });
      }
      if (path[1] === "runs" && path.length === 2) {
        const limit = Number(searchParams.get("limit") || "20");
        const safeLimit = Number.isInteger(limit) && limit > 0 && limit <= 50 ? limit : 20;
        return proxyRequest(request, `/analysis/runs?limit=${safeLimit}`, { method: "GET" });
      }
      if (path[1] === "runs" && path.length === 3) {
        return proxyRequest(request, `/analysis/runs/${encodeURIComponent(path[2])}`, {
          method: "GET",
        });
      }
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    default:
      return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}

/**
 * POST handler
 * - /api/portfolio/toggle-public -> POST /toggle-public
 * - /api/portfolio/positions/:id/visibility -> POST /positions/:id/visibility
 * - /api/portfolio/positions/visibility/batch -> POST /batch-toggle-position-visibility
 * - /api/portfolio/analysis -> POST /analysis (AI portfolio analysis)
 * - /api/portfolio/analysis/stock -> POST /analysis/stock (AI single stock analysis)
 * - /api/portfolio/analysis/position-plan -> POST /analysis/position-plan (AI position plan)
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const { path } = await params;

  // Route matching
  switch (path[0]) {
    case "toggle-public":
      return proxyRequest(request, "/toggle-public", {
        method: "POST",
        hasBody: true,
      });

    case "positions":
      // /api/portfolio/positions/visibility/batch -> POST /positions/visibility/batch
      // /api/portfolio/positions/:id/visibility -> POST /positions/:id/visibility
      if (path[1] === "visibility" && path[2] === "batch") {
        return proxyRequest(request, "/positions/visibility/batch", {
          method: "POST",
          hasBody: true,
        });
      } else if (path[2] === "visibility") {
        // path[1] is position ID
        const positionId = path[1];
        return proxyRequest(request, `/positions/${positionId}/visibility`, {
          method: "POST",
          hasBody: true,
        });
      }
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    case "manual-import":
      return proxyRequest(request, "/manual-import", {
        method: "POST",
        hasBody: true,
      });

    case "analysis":
      // /api/portfolio/analysis -> POST /analysis (full portfolio analysis)
      // /api/portfolio/analysis/stock -> POST /analysis/stock (single stock analysis)
      if (path.length === 1) {
        return proxyRequest(request, "/analysis", {
          method: "POST",
          hasBody: true,
        });
      } else if (path[1] === "stock") {
        return proxyRequest(request, "/analysis/stock", {
          method: "POST",
          hasBody: true,
        });
      } else if (path[1] === "position-plan") {
        return proxyRequest(request, "/analysis/position-plan", {
          method: "POST",
          hasBody: true,
        });
      }
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    case "community":
      // /api/portfolio/community/admin/comments/:id/restore -> POST (admins only)
      if (
        path[1] === "admin" &&
        path[2] === "comments" &&
        path[4] === "restore" &&
        path.length === 5
      ) {
        return proxyRequest(
          request,
          `/community/admin/comments/${encodeURIComponent(path[3])}/restore`,
          { method: "POST" },
        );
      }
      // /api/portfolio/community/members/:userId/comments -> POST .../comments
      if (path[1] === "members" && path[3] === "comments" && path.length === 4) {
        return proxyRequest(request, `/community/members/${encodeURIComponent(path[2])}/comments`, {
          method: "POST",
          hasBody: true,
        });
      }
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    default:
      return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}

/**
 * PUT handler
 * - /api/portfolio/privacy-settings -> PUT /privacy-settings
 * - /api/portfolio/community/membership -> PUT /community/membership
 */
export async function PUT(request: NextRequest, { params }: RouteParams) {
  const { path } = await params;

  switch (path[0]) {
    case "privacy-settings":
      return proxyRequest(request, "/privacy-settings", {
        method: "PUT",
        hasBody: true,
      });

    case "community":
      if (path[1] === "membership" && path.length === 2) {
        return proxyRequest(request, "/community/membership", { method: "PUT", hasBody: true });
      }
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    default:
      return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}

/**
 * DELETE handler
 * - /api/portfolio/manual-import -> DELETE /manual-import
 * - /api/portfolio/accounts/:id -> DELETE /accounts/:id
 * - /api/portfolio/community/comments/:id -> DELETE /community/comments/:id
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { path } = await params;

  switch (path[0]) {
    case "manual-import":
      return proxyRequest(request, "/manual-import", { method: "DELETE" });

    case "accounts":
      if (path.length === 2) {
        return proxyRequest(request, `/accounts/${encodeURIComponent(path[1])}`, {
          method: "DELETE",
        });
      }
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    case "community":
      if (path[1] === "comments" && path.length === 3) {
        return proxyRequest(request, `/community/comments/${encodeURIComponent(path[2])}`, {
          method: "DELETE",
        });
      }
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    default:
      return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
