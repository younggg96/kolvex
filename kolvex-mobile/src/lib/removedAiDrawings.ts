// Copied from the Web's components/youtube/removedAiDrawings.ts; web-source-parity keeps the two identical.
import type { Drawing } from "./technicalTypes";

/**
 * AI drawings are derived from a shared, immutable snapshot, so a user cannot edit them. Deleting
 * one leaves a marker with its ID among that user's own synced drawings: the line stays gone on
 * every device, undo brings it back, and nobody else's chart changes.
 */
const MAX_MARKERS = 100;

/** Time 0 tells a marker from the AI drawings that early versions stored here. */
export const isRemovalMarker = (item: Drawing) =>
  item.source === "ai" && item.points[0]?.time === 0;

const markerFor = (id: string): Drawing => ({
  id,
  type: "hline",
  points: [{ time: 0, price: 0 }],
  color: "rgb(0 0 0)",
  source: "ai",
});

/** The AI drawings this user has not deleted. */
export function keptAiDrawings(
  stored: Drawing[],
  aiDrawings: Drawing[],
): Drawing[] {
  const removed = new Set(
    stored.filter(isRemovalMarker).map((item) => item.id),
  );
  return removed.size
    ? aiDrawings.filter((item) => !removed.has(item.id))
    : aiDrawings;
}

/**
 * What to store after the chart's list becomes `next`: the manual drawings, plus a marker for
 * every AI drawing in `shownAi` that is no longer there.
 */
export function storedAfterEdit(
  stored: Drawing[],
  shownAi: Drawing[],
  next: Drawing[],
): Drawing[] {
  const kept = new Set(next.map((item) => item.id));
  const markers = [
    ...stored.filter(isRemovalMarker),
    ...shownAi
      .filter((item) => !kept.has(item.id))
      .map((item) => markerFor(item.id)),
  ];
  return [
    ...next.filter((item) => item.source !== "ai"),
    ...markers.slice(-MAX_MARKERS),
  ];
}

/** Drops the markers of one saved AI version, so choosing it again shows all of its lines. */
export function restoreAiVersion(
  stored: Drawing[],
  versionId: string,
): Drawing[] {
  return stored.filter(
    (item) =>
      !(isRemovalMarker(item) && item.id.startsWith(`ai-${versionId}-`)),
  );
}
