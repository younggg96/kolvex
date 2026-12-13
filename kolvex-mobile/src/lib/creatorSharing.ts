import type { Opinion } from "./models";
import { formatOpinionDate } from "./opinionDates";
export const CREATOR_SHARE_ORIGIN = "https://kolvex.app";
export type CreatorShareIdentity = {
  channel_id: string;
  channel_title?: string;
  channel_handle?: string;
};
export type CreatorLatestVideo = {
  creator?: { channel_title?: string } | null;
  video?: {
    video_id: string;
    video_summary?: string | null;
    video_title?: string;
    video_url?: string;
    opinion_date?: string | null;
    video_published_at?: string | null;
  } | null;
  opinions: Opinion[];
};
export const creatorShareUrl = (channelId: string) =>
  `${CREATOR_SHARE_ORIGIN}/share/creators/${encodeURIComponent(channelId)}`;
export function sourceVideoUrl(
  video?: NonNullable<CreatorLatestVideo["video"]> | null,
): string {
  if (!video) return "";
  try {
    const parsed = new URL(video.video_url || "");
    if (
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      ["youtube.com", "www.youtube.com", "youtu.be"].includes(parsed.hostname)
    )
      return parsed.href;
  } catch {
    /* Fall back to the verified video id. */
  }
  return /^[\w-]{11}$/.test(video.video_id)
    ? `https://www.youtube.com/watch?v=${video.video_id}`
    : "";
}

/** The whole-video summary travels on every opinion row of that video. */
export function creatorVideoSummary(
  data: CreatorLatestVideo | null | undefined,
): string {
  return (
    data?.video?.video_summary?.trim() ||
    data?.opinions
      .find((opinion) => opinion.video_summary?.trim())
      ?.video_summary?.trim() ||
    ""
  );
}

export function creatorShareContent(
  creator: CreatorShareIdentity,
  data: CreatorLatestVideo | null,
  locale: "zh" | "en",
  scope: "latest" | "video" = "latest",
) {
  const zh = locale === "zh";
  const name = (
    data?.creator?.channel_title ||
    creator.channel_title ||
    creator.channel_handle ||
    creator.channel_id
  ).replace(/[\r\n]+/g, " ");
  const title =
    scope === "video"
      ? zh
        ? `${name}的视频观点 · Kolvex`
        : `${name}'s video opinions · Kolvex`
      : zh
        ? `${name}的最新观点 · Kolvex`
        : `${name}'s latest opinions · Kolvex`;
  const url =
    scope === "video"
      ? sourceVideoUrl(data?.video)
      : creatorShareUrl(creator.channel_id);
  const date = data?.video
    ? formatOpinionDate(
        data.video.opinion_date || data.video.video_published_at,
        zh ? "zh-CN" : "en-US",
      )
    : "";
  const tickers =
    data?.opinions.map((opinion) => opinion.ticker).join(" · ") || "";
  const headline = Array.from(
    [title, date, tickers].filter(Boolean).join(" · "),
  )
    .slice(0, 100)
    .join("");
  const labels = zh
    ? { bullish: "看多", bearish: "看空", neutral: "中性", mixed: "分歧" }
    : {
        bullish: "Bullish",
        bearish: "Bearish",
        neutral: "Neutral",
        mixed: "Mixed",
      };
  const summaries =
    data?.opinions.map(
      (opinion) =>
        `${opinion.ticker} · ${labels[opinion.sentiment]}\n${opinion.summary || opinion.thesis || opinion.key_points?.join("\n") || (zh ? "详情见原视频" : "See the source video")}`,
    ) || [];
  // Only the summary the caller placed on the selection is shared.
  const videoSummary = data?.video?.video_summary?.trim();
  const text = [
    title,
    date ? `${date} · ${zh ? "美东日期" : "New York date"}` : "",
    data?.video?.video_title,
    videoSummary ? `${zh ? "视频概括" : "Video summary"}\n${videoSummary}` : "",
    ...summaries,
    url,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { title, headline, text, url };
}

/** Open the platform's composer; publishing remains an explicit user action. */
export function creatorSocialLinks(
  content: ReturnType<typeof creatorShareContent>,
) {
  const q = (values: Record<string, string>) =>
    Object.entries(values)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
  return [
    {
      name: "X",
      href: `https://twitter.com/intent/tweet?${q({ url: content.url, text: content.headline })}`,
    },
    {
      name: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?${q({ u: content.url })}`,
    },
    {
      name: "WhatsApp",
      href: `https://api.whatsapp.com/send?${q({ text: `${content.headline}\n${content.url}` })}`,
    },
  ];
}
export const creatorEmailLink = (
  content: ReturnType<typeof creatorShareContent>,
) =>
  `mailto:?subject=${encodeURIComponent(content.title)}&body=${encodeURIComponent(`${content.headline}\n${content.url}`)}`;

export function selectVideoContent(
  data: CreatorLatestVideo,
  excluded: ReadonlySet<string>,
  summary: boolean,
): CreatorLatestVideo {
  return {
    ...data,
    video: data.video
      ? {
          ...data.video,
          video_summary: summary ? creatorVideoSummary(data) : null,
        }
      : null,
    opinions: data.opinions.filter((o) => !excluded.has(o.id)),
  };
}

/** Keep full paragraphs together where possible, including in long CJK summaries. */
export function posterPages(body: string, limit = 420) {
  const pages: string[] = [];
  let page = "",
    size = 0;
  for (const paragraph of body.split("\n\n")) {
    const weight = (char: string) =>
      char === "\n" ? 32 : char.charCodeAt(0) < 128 ? 1 : 2;
    const units = Array.from(paragraph);
    if (page && size + 64 + units.reduce((n, c) => n + weight(c), 0) > limit) {
      pages.push(page);
      page = "";
      size = 0;
    }
    if (page) {
      page += "\n\n";
      size += 64;
    }
    for (const char of units) {
      if (size + weight(char) > limit) {
        pages.push(page);
        page = "";
        size = 0;
      }
      page += char;
      size += weight(char);
    }
  }
  if (page) pages.push(page);
  return pages;
}
