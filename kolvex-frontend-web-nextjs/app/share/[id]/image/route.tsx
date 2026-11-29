/* eslint-disable @next/next/no-img-element -- ImageResponse embeds raster assets directly. */
import { ImageResponse } from "next/og";
import { KOLVEX_WORDMARK } from "@/lib/brandAssets";
import { SHARE_POSTER_SIZE, sharePosterContent } from "@/lib/contentShare";
import { formatOpinionDate } from "@/lib/opinionDates";
import { cjkFont } from "../cjkFont";
import { getSharePresentation } from "../data";
import { shareImageColors } from "../imageColors";
import { loadShareAvatar, loadWordmark } from "./assets";

export const revalidate = 600;

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const presentation = await getSharePresentation(params.id);
  if (!presentation) return new Response(null, { status: 404 });
  const { share } = presentation;
  const theme = presentation.theme ?? { mode: "light", palette: "green" };

  const { kind, title, author, body, tickers, url } = sharePosterContent(share, params.id);
  const date = formatOpinionDate(
    share.card.published_at,
    share.locale === "en" ? "en-US" : "zh-CN",
  );
  const cardAuthor = share.locked ? null : share.card.author;
  const authorName =
    share.locale === "en" ? cardAuthor?.name_en || cardAuthor?.name : cardAuthor?.name;
  const initial = Array.from(authorName?.trim() || "")[0];
  const byline = (share.kind === "research" ? authorName : author) ?? "";
  const [font, wordmark, avatar, colors] = await Promise.all([
    cjkFont("Kolvex…" + [kind, title, byline, initial, date, body, ...tickers, url].join(" ")),
    loadWordmark(theme.mode),
    loadShareAvatar(share),
    shareImageColors(theme),
  ]);
  const { background, foreground: ink, muted, border: rule, accent: brand } = colors;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: "76px 88px 72px",
        background,
        color: ink,
        fontFamily: font ? "Noto Sans SC" : "sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: `2px solid ${rule}`,
          paddingBottom: 34,
        }}
      >
        {wordmark ? (
          <img
            src={wordmark}
            width={176}
            height={(176 * KOLVEX_WORDMARK.height) / KOLVEX_WORDMARK.width}
            alt="Kolvex"
          />
        ) : (
          <div style={{ fontSize: 42, fontWeight: 700, color: brand }}>Kolvex</div>
        )}
        <div style={{ fontSize: 29, color: muted }}>{kind}</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 48, marginBottom: 44 }}>
        {(avatar || initial || byline || date) && (
          <div style={{ display: "flex", alignItems: "center", gap: 20, marginBottom: 28 }}>
            {avatar ? (
              <img
                src={avatar}
                alt={authorName || ""}
                width={76}
                height={76}
                style={{ borderRadius: 38 }}
              />
            ) : initial ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 76,
                  height: 76,
                  borderRadius: 38,
                  color: brand,
                  background: rule,
                  fontSize: 32,
                }}
              >
                {initial}
              </div>
            ) : null}
            {(byline || date) && (
              <div
                style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: 4 }}
              >
                {byline && (
                  <div style={{ display: "block", fontSize: 30, fontWeight: 700, lineClamp: 1 }}>
                    {byline}
                  </div>
                )}
                {date && <div style={{ fontSize: 25, color: muted }}>{date}</div>}
              </div>
            )}
          </div>
        )}
        <div
          style={{
            display: "block",
            fontSize: 60,
            lineHeight: 1.21,
            fontWeight: 700,
            lineClamp: 3,
            wordBreak: "break-word",
          }}
        >
          {title}
        </div>
        {body && (
          <div
            style={{
              display: "block",
              fontSize: 36,
              lineHeight: 1.63,
              marginTop: 34,
              lineClamp: 6,
              wordBreak: "break-word",
              color: muted,
            }}
          >
            {body}
          </div>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
        {tickers.length > 0 && (
          <div style={{ display: "flex", gap: 14, marginBottom: 30 }}>
            {tickers.map((ticker) => (
              <div
                key={ticker}
                style={{
                  display: "flex",
                  padding: "9px 20px",
                  border: `2px solid ${rule}`,
                  borderRadius: 999,
                  fontSize: 29,
                  color: brand,
                }}
              >
                {ticker}
              </div>
            ))}
          </div>
        )}
        <div style={{ borderTop: `2px solid ${rule}`, paddingTop: 28, fontSize: 27, color: muted }}>
          {url}
        </div>
      </div>
    </div>,
    {
      ...SHARE_POSTER_SIZE,
      headers: { "Cache-Control": "public, max-age=0, must-revalidate" },
      fonts: font ? [{ name: "Noto Sans SC", data: font, weight: 500, style: "normal" }] : [],
    },
  );
}
