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

export function mostLikely(outcomes: FedWatchOutcome[]): FedWatchOutcome | undefined {
  return outcomes.reduce<FedWatchOutcome | undefined>(
    (best, item) => (!best || item.probability > best.probability ? item : best),
    undefined,
  );
}

/** Calendar days in New York from `now` to an FOMC meeting date; negative once it has passed. */
export function daysUntilMeeting(meetingDate: string, now = new Date()): number {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now);
  return Math.round((Date.parse(meetingDate) - Date.parse(today)) / 86_400_000);
}

/** Rows for the meeting × target-range grid; falls back to the next meeting alone. */
export function meetingGrid(snapshot: FedWatchSnapshot) {
  const meetings: Pick<FedWatchMeeting, "meeting_date" | "outcomes">[] = snapshot.meetings?.length
    ? snapshot.meetings
    : snapshot.meeting_date && snapshot.outcomes.length
      ? [{ meeting_date: snapshot.meeting_date, outcomes: snapshot.outcomes }]
      : [];
  const current = snapshot.current_target?.lower_bp;
  const lowers = new Set<number>();
  for (const meeting of meetings)
    for (const item of meeting.outcomes)
      if (item.probability > 0 || item.lower_bp === current) lowers.add(item.lower_bp);
  const columns = [...lowers].sort((a, b) => a - b);
  const rows = meetings.map((meeting) => ({
    meeting_date: meeting.meeting_date,
    cells: columns.map(
      (lower) => meeting.outcomes.find((item) => item.lower_bp === lower)?.probability ?? null,
    ),
  }));
  return { columns, rows };
}

/** One grid row's ranges with a non-zero probability, lowest range first. */
export function meetingOutcomes(columns: number[], cells: (number | null)[]): FedWatchOutcome[] {
  return columns.flatMap((lower_bp, index) => {
    const probability = cells[index];
    return probability ? [{ lower_bp, upper_bp: lower_bp + 25, probability }] : [];
  });
}

export async function getFedWatch(signal: AbortSignal): Promise<FedWatchSnapshot> {
  const response = await fetch("/api/market/fedwatch", { signal, cache: "no-store" });
  if (!response.ok)
    throw Object.assign(new Error("FedWatch unavailable"), { status: response.status });
  return response.json();
}
