import { reportDifferences, type ReportComparison } from "@/lib/publicEquity";
import { chineseName } from "@/lib/publicDiscovery";
import { ResearchDetailView } from "@/components/public/ResearchDetailView";
import { notFound } from "next/navigation";
import { applyResearchTranslation, storedTranslation } from "@/lib/researchTranslation";
import { getPublicResearch, getChanges } from "@/lib/publicContent";
import { publicResearchPath, publicStockPath } from "@/lib/publicRoutes";
import { localizedMetadata, breadcrumbData, plainExcerpt } from "@/lib/publicSeo";
import { SITE_URL } from "@/lib/seo";
import { ReadingSchema } from "@/components/public/ReadingSchema";

// Also served as `/en/research/[id]`, which reads the original English report.
type Props = { params: { id: string; english?: boolean } };

// Render each report on first visit, then serve it from the ISR cache.
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props) {
  const report = await getPublicResearch(params.id);
  if (!report) notFound();
  const chinese = applyResearchTranslation(report, storedTranslation(report, "zh"));
  const metadata = localizedMetadata(
    (params.english ? "/en" : "") + publicResearchPath(report.id),
    [
      `${chineseName(report.ticker, "")} ${report.ticker} 股票研究 — ${report.trade_date} | Kolvex`,
      plainExcerpt(
        chinese.full_signal ||
          chinese.investment_plan ||
          `${report.ticker} 已发布 AI 股票研究，阅读市场、基本面证据与多方讨论。`,
      ),
    ],
    [
      `${report.ticker} stock research — ${report.trade_date} | Kolvex`,
      plainExcerpt(
        report.full_signal ||
          report.investment_plan ||
          `Published AI stock research on ${report.ticker}: market and fundamental evidence and the bull and bear debate.`,
      ),
    ],
  );
  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph,
      type: "article",
      ...(report.published_at ? { publishedTime: report.published_at } : {}),
    },
  };
}

export default async function ResearchDetailPage({ params }: Props) {
  const report = await getPublicResearch(params.id);
  if (!report) notFound();
  const english = !!params.english;
  const prefix = english ? "/en" : "";
  const title = english ? `${report.ticker} stock research` : `${report.ticker} 股票研究`;
  const chinese = storedTranslation(report, "zh");
  const localized = applyResearchTranslation(report, chinese);
  let comparison: ReportComparison | null | undefined;
  try {
    const context = await getChanges(report.id);
    if (context) {
      const prior = await getPublicResearch(context.prior.id);
      if (prior && prior.ticker === report.ticker) {
        const translated = applyResearchTranslation(prior, storedTranslation(prior, "zh"));
        comparison = {
          context,
          en: reportDifferences(prior, report),
          zh: reportDifferences(translated, localized),
        };
      }
    }
  } catch {
    comparison = null;
  }
  const author = report.author?.full_name || report.author?.username || "Kolvex";
  return (
    <>
      <ReadingSchema
        data={breadcrumbData([
          { name: english ? "Stock research" : "股票研究", path: prefix + "/research" },
          { name: title, path: prefix + publicResearchPath(report.id) },
        ])}
      />
      <ReadingSchema
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          headline: `${title} — ${report.trade_date}`,
          description: plainExcerpt(
            (english ? report : localized).full_signal ||
              (english ? report : localized).investment_plan ||
              title,
          ),
          mainEntityOfPage: `${SITE_URL}${prefix}${publicResearchPath(report.id)}`,
          ...(report.published_at ? { datePublished: report.published_at } : {}),
          author: { "@type": report.author ? "Person" : "Organization", name: author },
          about: { "@type": "Corporation", tickerSymbol: report.ticker },
          genre: english ? "AI-generated stock research" : "AI 生成的股票研究",
          inLanguage: english ? "en" : "zh-CN",
          isAccessibleForFree: true,
          publisher: { "@type": "Organization", name: "Kolvex", url: SITE_URL },
        }}
      />
      <ResearchDetailView
        author={author}
        comparison={comparison}
        chinese={chinese}
        report={{
          ticker: report.ticker,
          selection: report.selection,
          id: report.id,
          trade_date: report.trade_date,
          published_at: report.published_at,
          final_decision: report.final_decision,
          full_signal: report.full_signal,
          investment_plan: report.investment_plan,
          market_report: report.market_report,
          sentiment_report: report.sentiment_report,
          news_report: report.news_report,
          fundamentals_report: report.fundamentals_report,
          trader_plan: report.trader_plan,
          investment_debate: report.investment_debate,
          risk_debate: report.risk_debate,
        }}
      />
    </>
  );
}
