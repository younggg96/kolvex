import { ImageResponse } from "next/og";
import {
  SHARE_KIND_LABELS,
  SHARE_PREVIEW_SIZE,
  shareHeadline,
  shareSummary,
} from "@/lib/contentShare";
import { cjkFont } from "./cjkFont";
import { getSharePresentation } from "./data";
import { shareImageColors } from "./imageColors";

export const alt = "Kolvex share";
export const size = SHARE_PREVIEW_SIZE;
export const contentType = "image/png";
export const revalidate = 600;

const clip = (text: string, limit: number) => {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  return chars.length <= limit ? chars.join("") : chars.slice(0, limit - 1).join("") + "…";
};

export default async function ShareImage({ params }: { params: { id: string } }) {
  const presentation = await getSharePresentation(params.id);
  if (!presentation) return new Response(null, { status: 404 });
  const { share, theme } = presentation;
  const zh = share.locale !== "en";
  const kind = SHARE_KIND_LABELS[share.kind][zh ? 1 : 0];
  const headline = clip(shareHeadline(share, zh), 44);
  const body = shareSummary(share, zh);
  const tickers = share.card.tickers.slice(0, 4).join("  ");
  const footer = zh
    ? "kolvex.app · 观点可追溯到原始来源"
    : "kolvex.app · every opinion links to its source";
  const [font, colors] = await Promise.all([
    cjkFont(kind + headline + body + tickers + footer),
    shareImageColors(theme ?? { mode: "dark", palette: "green" }),
  ]);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "60px 72px",
        background: colors.background,
        color: colors.foreground,
        fontFamily: font ? "Noto Sans SC" : "sans-serif",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", fontSize: 32, fontWeight: 700, color: colors.accent }}>
          Kolvex
        </div>
        <div style={{ display: "flex", fontSize: 24, color: colors.muted }}>{kind}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 50, fontWeight: 500, lineHeight: 1.25 }}>
          {headline}
        </div>
        {body && (
          <div
            style={{
              display: "flex",
              fontSize: 28,
              marginTop: 28,
              lineHeight: 1.55,
              color: colors.muted,
            }}
          >
            {body}
          </div>
        )}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 22,
          color: colors.muted,
        }}
      >
        <div style={{ display: "flex" }}>{footer}</div>
        <div style={{ display: "flex", color: colors.accent }}>{tickers}</div>
      </div>
    </div>,
    {
      ...size,
      headers: { "Cache-Control": "public, max-age=0, must-revalidate" },
      fonts: font ? [{ name: "Noto Sans SC", data: font, weight: 500, style: "normal" }] : [],
    },
  );
}
