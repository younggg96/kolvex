export type MoveReason = {
  symbol: string;
  /** The trading day explained, in New York. */
  session: string;
  change_percent: number;
  sp500_change_percent: number | null;
  industry: string | null;
  industry_change_percent: number | null;
  found: boolean;
  reason: string;
  sources: { title: string; publisher: string | null; published: string; link: string }[];
  articles_read: number;
  model_id: string;
};

/** A reason without a source is not shown, whatever the server says. */
export function isMoveReason(value: unknown): value is MoveReason {
  const data = value as MoveReason | null;
  return (
    !!data &&
    typeof data === "object" &&
    typeof data.session === "string" &&
    Number.isFinite(data.change_percent) &&
    Array.isArray(data.sources) &&
    (data.found === false ||
      (data.found === true &&
        typeof data.reason === "string" &&
        data.reason.length > 0 &&
        data.sources.length > 0 &&
        data.sources.every((source) => /^https?:\/\//.test(source.link))))
  );
}

export async function requestMoveReason(
  symbol: string,
  body: { model: string; locale: string; regenerate: boolean },
  signal: AbortSignal,
): Promise<MoveReason> {
  const response = await fetch(`/api/market/move-reason/${encodeURIComponent(symbol)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "ai_unavailable");
  if (!isMoveReason(data)) throw new Error("ai_answer_invalid");
  return data;
}
