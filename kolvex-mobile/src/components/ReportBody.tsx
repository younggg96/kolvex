import { useState } from "react";
import { ActivityIndicator, Pressable, Share, View } from "react-native";
import { router } from "expo-router";
import { useTheme } from "../lib/theme";
import type { TradingAnalysis } from "../lib/contentTypes";
import { exportText } from "../lib/exportFile";
import { buildFullReport } from "../lib/fullReport";
import { useText } from "../lib/i18n";
import {
  useResearchTranslation,
  type ResearchTranslationControl,
} from "../lib/useResearchTranslation";
import { useAuth } from "../state/Auth";
import { usePreferences } from "../state/Preferences";
import { Button, Copy, Failure, Glass, Section } from "./UI";
import { TextBody } from "./Content";
import { ShareButton } from "./ContentShare";
import { Direction } from "./Decision";
function ReportSection({
  title,
  text,
  symbols,
}: {
  title: string;
  text: string;
  symbols: string[];
}) {
  return (
    <Glass style={{ padding: 20, gap: 16 }}>
      <Section title={title} />
      <TextBody text={text} symbols={symbols} />
    </Glass>
  );
}
/**
 * The Web's ResearchTranslationNotice: one language bar above the report. Switch between the
 * stored translation and the English original, or ask for a translation (the reader's model,
 * then saved for everyone).
 */
function TranslationNotice({
  control,
}: {
  control: ResearchTranslationControl;
}) {
  const t = useTheme();
  const { state, showOriginal, setShowOriginal, translate, error } = control;
  if (state === "original") return null;
  const notConfigured = state === "error" && error === "ai_not_configured";
  const message =
    state === "translated"
      ? showOriginal
        ? "正在显示英文原文。"
        : "已显示中文翻译，研究原文为英文。"
      : state === "translating"
        ? "正在翻译成中文，完成后会自动显示，通常需要一两分钟。"
        : state === "error"
          ? notConfigured
            ? "翻译需要先在设置中添加所选模型的 API Key。"
            : "翻译没有完成，请重试。"
          : "这份报告只有英文原文。翻译会使用你在设置中选择的模型，完成后所有人都能看到中文版本。";
  return (
    <View
      accessibilityRole={state === "error" ? "alert" : undefined}
      accessibilityLiveRegion={state === "translating" ? "polite" : undefined}
      style={{
        gap: 10,
        padding: 12,
        borderRadius: 16,
        backgroundColor: t.wash,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {state === "translating" && (
          <ActivityIndicator size="small" color={t.secondary} />
        )}
        <View style={{ flex: 1 }}>
          <Copy size={12} color={state === "error" ? t.negative : t.secondary}>
            {message}
          </Copy>
        </View>
      </View>
      {state === "translated" ? (
        <Button size="sm" onPress={() => setShowOriginal(!showOriginal)}>
          {showOriginal ? "查看中文翻译" : "查看英文原文"}
        </Button>
      ) : state === "missing" ? (
        <Button size="sm" onPress={() => void translate()}>
          翻译成中文
        </Button>
      ) : notConfigured ? (
        <Button size="sm" onPress={() => router.push("/settings?tab=api-keys")}>
          前往设置
        </Button>
      ) : state === "error" ? (
        <Button size="sm" onPress={() => void translate()}>
          重试
        </Button>
      ) : null}
    </View>
  );
}
/**
 * The Web's DebateCard: the judge's verdict first on a tinted panel, then each side as
 * a collapsible panel. Running histories are left to the exported full report.
 */
function Debate({
  title,
  debate,
  bull,
  bear,
  symbols,
}: {
  title: string;
  debate: object;
  bull: string;
  bear: string;
  symbols: string[];
}) {
  const t = useTheme();
  const record = debate as Record<string, unknown>;
  const keys = Object.keys(record);
  const pick = (test: (key: string) => boolean) => {
    const key = keys.find(test);
    const value = key ? record[key] : null;
    return typeof value === "string" && value ? value : null;
  };
  const bullText = pick((k) => k.includes("bull") || k.includes("aggressive"));
  const bearText = pick(
    (k) => k.includes("bear") || k.includes("conservative"),
  );
  const judgeText = pick((k) => k.includes("judge"));
  if (!bullText && !bearText && !judgeText) return null;
  return (
    <Glass style={{ padding: 20, gap: 16 }}>
      <Section title={title} />
      {!!judgeText && (
        <View
          style={{
            gap: 12,
            padding: 16,
            borderRadius: 20,
            backgroundColor: t.wash,
          }}
        >
          <Copy bold>评审结论</Copy>
          <TextBody text={judgeText} symbols={symbols} />
        </View>
      )}
      {!!bullText && (
        <DebatePanel
          label={bull}
          text={bullText}
          tone={t.accent}
          symbols={symbols}
        />
      )}
      {!!bearText && (
        <DebatePanel
          label={bear}
          text={bearText}
          tone={t.negative}
          symbols={symbols}
        />
      )}
    </Glass>
  );
}
function DebatePanel({
  label,
  text,
  tone,
  symbols,
}: {
  label: string;
  text: string;
  tone: string;
  symbols: string[];
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View
      style={{
        borderRadius: 20,
        borderWidth: 1,
        borderColor: t.rim,
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          minHeight: 48,
          paddingHorizontal: 16,
        }}
      >
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: tone,
          }}
        />
        <View style={{ flex: 1 }}>
          <Copy size={14} bold>
            {label}
          </Copy>
        </View>
        <Copy muted localize={false}>
          {open ? "⌃" : "⌄"}
        </Copy>
      </Pressable>
      {open && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
          <TextBody text={text} symbols={symbols} />
        </View>
      )}
    </View>
  );
}
function ReportActions({ item }: { item: TradingAnalysis }) {
  const text = useText();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const report = () =>
    buildFullReport(item, {
      market: text("市场分析"),
      sentiment: text("社交情绪"),
      news: text("新闻分析"),
      fundamentals: text("基本面"),
      investmentDebate: text("多空讨论"),
      investmentPlan: text("投资研究"),
      traderPlan: text("交易研究"),
      riskDebate: text("风险讨论"),
      finalSignal: text("完整信号"),
      bullResearcher: text("多方研究员"),
      bearResearcher: text("空方研究员"),
      aggressiveAnalyst: text("激进分析师"),
      conservativeAnalyst: text("保守分析师"),
      judgeDecision: text("评审结论"),
    });
  async function run(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {/* As on the Web: a published report gets a share link, anything else shares its text. */}
        {item.is_published && item.status === "completed" ? (
          <ShareButton
            label
            size="md"
            target={{ kind: "research", sourceId: item.id }}
          />
        ) : (
          <Button
            disabled={busy}
            onPress={() =>
              void run(() =>
                Share.share({
                  title: `${item.ticker} — ${item.trade_date}`,
                  message: report(),
                }),
              )
            }
          >
            分享研究报告
          </Button>
        )}
        <Button
          disabled={busy}
          onPress={() =>
            void run(() =>
              exportText(
                `${item.ticker}_${item.trade_date}`,
                "md",
                "text/markdown",
                "net.daringfireball.markdown",
                report(),
              ),
            )
          }
        >
          导出完整报告
        </Button>
      </View>
      {failed && <Failure message="此环境无法导出或分享，请稍后重试。" />}
    </View>
  );
}
export function ReportBody({ item: source }: { item: TradingAnalysis }) {
  const { locale } = usePreferences();
  const user = useAuth().session?.user.id ?? "";
  const translation = useResearchTranslation(source, locale, user);
  // Sections, debates and the exported report all read the shown language.
  const item = translation.analysis ?? source;
  // `final_decision` is a rating code (BUY / SELL / HOLD), shown as a fixed label rather
  // than a translatable section.
  const sections: [keyof TradingAnalysis, string][] = [
    ["market_report", "市场分析"],
    ["news_report", "新闻分析"],
    ["sentiment_report", "社交情绪"],
    ["fundamentals_report", "基本面"],
    ["investment_plan", "投资研究"],
    ["trader_plan", "交易研究"],
    ["full_signal", "完整信号"],
  ];
  return (
    <>
      <TranslationNotice control={translation} />
      <ReportActions item={item} />
      {!!item.final_decision && (
        <Glass style={{ padding: 20, gap: 16 }}>
          <Section title="研究结论" />
          <Direction value={item.final_decision} size={20} />
        </Glass>
      )}
      {sections.map(([key, title]) =>
        typeof item[key] === "string" && item[key] ? (
          <ReportSection
            key={key}
            title={title}
            text={item[key] as string}
            symbols={[item.ticker]}
          />
        ) : null,
      )}
      {item.investment_debate && (
        <Debate
          title="多空讨论"
          debate={item.investment_debate}
          bull="多方研究员"
          bear="空方研究员"
          symbols={[item.ticker]}
        />
      )}
      {item.risk_debate && (
        <Debate
          title="风险讨论"
          debate={item.risk_debate}
          bull="激进分析师"
          bear="保守分析师"
          symbols={[item.ticker]}
        />
      )}
      <Copy muted size={12}>
        AI 研究可能存在错误，请结合原始资料核实，不构成投资建议。
      </Copy>
    </>
  );
}
