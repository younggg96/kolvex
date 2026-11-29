import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SharedPage from "@/components/share/SharedPage";
import {
  SHARE_PREVIEW_SIZE,
  shareHeadline,
  sharePath,
  shareSummary,
  shareUrl,
} from "@/lib/contentShare";
import { publicPageMetadata } from "@/lib/seo";
import { getSharePresentation } from "./data";

type Props = { params: { id: string } };

// Cache rendered share pages (ISR); keep in sync with PUBLIC_CONTENT_REVALIDATE_SECONDS.
// Stopping a share revalidates its path at once.
export const revalidate = 600;

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const presentation = await getSharePresentation(params.id);
  if (!presentation) notFound();
  const { share } = presentation;
  const zh = share.locale === "zh";
  const title = shareHeadline(share, zh);
  const path = sharePath(params.id);
  const description =
    shareSummary(share, zh) ||
    (zh
      ? "在 Kolvex 查看这条分享，保留来源与日期。"
      : "Read this share on Kolvex, with its source and date.");
  const metadata = publicPageMetadata(`${title} · Kolvex`, description, path);
  const image = {
    url: `${shareUrl(params.id)}/opengraph-image`,
    ...SHARE_PREVIEW_SIZE,
    alt: title,
  };
  return {
    ...metadata,
    openGraph: { ...metadata.openGraph, locale: zh ? "zh_CN" : "en_US", images: [image] },
    twitter: { ...metadata.twitter, card: "summary_large_image", images: [image] },
    // Shares are personal snapshots; they are reachable by link, not listed in search.
    robots: { index: false, follow: true },
  };
}

export default async function SharePage({ params }: Props) {
  const presentation = await getSharePresentation(params.id);
  if (!presentation) notFound();
  return <SharedPage share={presentation.share} />;
}
