// CME FedWatch snapshot. Everything except `readFedWatch` is a verbatim copy of the Web's
// lib/fedwatch.ts (checked by tests/web-source-parity.test.ts); the App reads FastAPI
// directly instead of the Next.js proxy.
import { apiRequest } from "./http";

export interface FedWatchOutcome {
  lower_bp: number;
  upper_bp: number;
  probability: number;
}

export interface FedWatchMeeting {
  meeting_date: string;
  /** Probability-weighted midpoint of the target ranges, in basis points. */
  expected_bp: number;
  outcomes: FedWatchOutcome[];
}

export interface FedWatchSnapshot {
  status: "ready" | "stale" | "unavailable" | "pending";
  as_of: string | null;
  fetched_at: string | null;
  meeting_date?: string;
  decision_at?: string;
  current_target?: { lower_bp: number; upper_bp: number };
  probabilities: {
    cut: number;
    cut_25: number;
    cut_50_plus: number;
    unchanged: number;
    hike: number;
  } | null;
  outcomes: FedWatchOutcome[];
  /** Every listed FOMC meeting; null when CME's all-meetings table could not be read. */
  meetings?: FedWatchMeeting[] | null;
}

export function mostLikely(
  outcomes: FedWatchOutcome[],
): FedWatchOutcome | undefined {
  return outcomes.reduce<FedWatchOutcome | undefined>(
    (best, item) =>
      !best || item.probability > best.probability ? item : best,
    undefined,
  );
}

/** Rows for the meeting × target-range grid; falls back to the next meeting alone. */
export function meetingGrid(snapshot: FedWatchSnapshot) {
  const meetings: Pick<FedWatchMeeting, "meeting_date" | "outcomes">[] =
    snapshot.meetings?.length
      ? snapshot.meetings
      : snapshot.meeting_date && snapshot.outcomes.length
        ? [{ meeting_date: snapshot.meeting_date, outcomes: snapshot.outcomes }]
        : [];
  const current = snapshot.current_target?.lower_bp;
  const lowers = new Set<number>();
  for (const meeting of meetings)
    for (const item of meeting.outcomes)
      if (item.probability > 0 || item.lower_bp === current)
        lowers.add(item.lower_bp);
  const columns = [...lowers].sort((a, b) => a - b);
  const rows = meetings.map((meeting) => ({
    meeting_date: meeting.meeting_date,
    cells: columns.map(
      (lower) =>
        meeting.outcomes.find((item) => item.lower_bp === lower)?.probability ??
        null,
    ),
  }));
  return { columns, rows };
}

/** The backend's 15-minute FedWatch cache; signed-in users only. */
export function readFedWatch(user: string, signal: AbortSignal) {
  return apiRequest<FedWatchSnapshot>("/market/fedwatch", {
    authenticated: true,
    expectedUser: user,
    signal,
    timeout: 35_000,
  });
}
