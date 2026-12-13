import type { PriceBar } from "../technicalTypes";
export const GRAPH_MIN_BARS = 8;
type GraphView = { start: number; end: number };

export const REPLAY_SPEEDS = [1, 2, 4] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

/** Pick a starting point inside the visible window, with at least one bar left to play. */
export function defaultReplayStart(view: GraphView, count: number) {
  const first = Math.max(Math.floor(view.start), 0);
  const last = Math.min(Math.ceil(view.end) - 1, count - 1);
  return Math.max(0, Math.min(Math.floor((first + last) / 2), count - 2));
}

export function replayPosition(index: number, count: number) {
  return Math.min(Math.max(Math.trunc(index), 0), count - 1);
}

/** Preserve the zoom and keep the newest revealed bar visible after a seek or step. */
export function replayWindow(span: number, position: number) {
  const count = position + 1;
  return {
    start: count - Math.min(Math.max(span, GRAPH_MIN_BARS), count),
    end: count,
  };
}

export type ReplaySession = {
  bars: PriceBar[];
  position: number;
  choosing: boolean;
  playing: boolean;
  speed: ReplaySpeed;
  span: number;
  offset: number;
};
export function beginReplay(
  bars: PriceBar[],
  view: GraphView,
): ReplaySession | null {
  if (bars.length < 2) return null;
  return {
    bars,
    position: defaultReplayStart(view, bars.length),
    choosing: true,
    playing: false,
    speed: 1,
    span: view.end - view.start,
    offset: bars.length - view.end,
  };
}
export function seekReplay(
  current: ReplaySession,
  index: number,
  playing = false,
): ReplaySession {
  const position = replayPosition(index, current.bars.length);
  return {
    ...current,
    position,
    choosing: false,
    playing: playing && position < current.bars.length - 1,
    offset: 0,
  };
}
export function advanceReplay(current: ReplaySession | null) {
  return current?.playing
    ? seekReplay(current, current.position + 1, true)
    : current;
}
export function replayBars(session: ReplaySession) {
  return session.choosing
    ? session.bars
    : session.bars.slice(0, session.position + 1);
}
