import type { YouTubeOpinion } from "./youtubeOpinionsApi";

const OPINION_PARAM = "opinion";

/** Element id of an opinion's card in the opinion history. */
export const opinionAnchor = (id: string) => `opinion-${id}`;

/** The opinion a link into the explorer asks for. */
export const wantedOpinionId = (search: string) => new URLSearchParams(search).get(OPINION_PARAM);

/** The creator's page for this stock, opened at this opinion. */
export function creatorOpinionHref({
  id,
  channel_id,
  ticker,
}: Pick<YouTubeOpinion, "id" | "channel_id" | "ticker">): string {
  const params = new URLSearchParams({
    tab: "creators",
    stock: ticker,
    creator: channel_id,
    [OPINION_PARAM]: id,
  });
  return `/dashboard/youtube-opinions?${params}`;
}
