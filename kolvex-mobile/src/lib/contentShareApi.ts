// The Web's lib/contentShareApi.ts, calling FastAPI directly as the App does everywhere.
// The Web goes through its /api/shares proxy, which forwards the backend's `detail` as
// `error`; here the same code arrives as ApiError.detail.
import { ApiError, apiRequest } from "./http";
import type { ContentShare, ShareListItem, ShareTarget } from "./contentShare";

/** Backend error code, or "unavailable" for anything without one (network, 5xx). */
export function shareErrorCode(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "unauthorized";
    if (error.detail && error.status < 500) return error.detail;
  }
  return "unavailable";
}

const signedIn = (user: string) => ({
  authenticated: true,
  expectedUser: user,
});

export function createShare(
  user: string,
  target: ShareTarget,
  locale: "zh" | "en",
  includeQuestion = true,
): Promise<ContentShare> {
  return apiRequest<ContentShare>("/shares", {
    ...signedIn(user),
    method: "POST",
    body: {
      kind: target.kind,
      source_id: target.sourceId,
      locale,
      excerpt: target.excerpt || "",
      include_question: includeQuestion,
    },
  });
}

export const revokeShare = (user: string, id: string) =>
  apiRequest<{ revoked: boolean }>(`/shares/${encodeURIComponent(id)}`, {
    ...signedIn(user),
    method: "DELETE",
  });

export const listShares = (user: string, signal?: AbortSignal) =>
  apiRequest<{ items: ShareListItem[] }>("/shares", {
    ...signedIn(user),
    signal,
  });
