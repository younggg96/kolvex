// The grouping inside the Web's XPostMedia (components/x/XPostMedia.tsx): one attachment per
// original media link, matched to the files the backend archived for it. A video's poster is
// stored as its own asset under the same source URL, so the two are merged into one entry.
import type { XMediaAsset } from "./contentTypes";

export interface XMediaEntry {
  source: string;
  asset?: XMediaAsset;
  poster?: XMediaAsset;
}

export function xMediaEntries(
  assets: XMediaAsset[] = [],
  sourceLinks: string[] = [],
): XMediaEntry[] {
  const entries = new Map<string, XMediaEntry>();
  for (const source of sourceLinks)
    entries.set(source.toLowerCase(), { source });
  for (const asset of assets) {
    const key = asset.source_url.toLowerCase();
    const entry = entries.get(key) ?? { source: asset.source_url };
    if (asset.kind === "video_poster") entry.poster = asset;
    else entry.asset = asset;
    entries.set(key, entry);
  }
  return [...entries.values()];
}

/** Same test as the Web: a video asset, a poster, or an X video link. */
export function isXVideo(entry: XMediaEntry) {
  return (
    entry.asset?.kind === "video" ||
    !!entry.poster ||
    entry.source.includes("/video/")
  );
}
