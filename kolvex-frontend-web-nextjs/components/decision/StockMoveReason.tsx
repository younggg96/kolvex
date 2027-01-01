"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAvailableProviders } from "@/hooks/useAvailableProviders";
import { MODEL_CONFIGS, PROVIDER_NAME_TO_ID } from "@/lib/aiModels";
import { useTranslation } from "@/lib/i18n";
import { requestMoveReason, type MoveReason } from "@/lib/moveReason";
import { Change, useCopy } from "./shared";

/** "Why did it move?": runs the user's own model, and only when they press the button. */
export default function StockMoveReason({ symbol }: { symbol: string }) {
  const c = useCopy();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4">
      <Button
        variant="outline"
        size="sm"
        aria-expanded={open}
        aria-controls="move-reason"
        onClick={() => setOpen((value) => !value)}
      >
        {c("Why did it move?", "为什么涨跌？")}
      </Button>
      {open && <ReasonPanel key={symbol} symbol={symbol} />}
    </div>
  );
}

function ReasonPanel({ symbol }: { symbol: string }) {
  const c = useCopy();
  const { locale } = useTranslation();
  const {
    availableProviders,
    loading: providersLoading,
    refresh: refreshProviders,
  } = useAvailableProviders();
  const eligible = MODEL_CONFIGS.filter((item) =>
    availableProviders?.includes(PROVIDER_NAME_TO_ID[item.provider]),
  );
  const [chosen, setChosen] = useState("");
  const model = eligible.some((item) => item.id === chosen) ? chosen : (eligible[0]?.id ?? "");
  const [result, setResult] = useState<MoveReason | null>(null);
  const [request, setRequest] = useState<{ pending: boolean; error?: string }>({ pending: false });
  const controller = useRef<AbortController | null>(null);

  // An answer is written in one language, so switching language clears it.
  useEffect(() => {
    setResult(null);
    setRequest({ pending: false });
    return () => controller.current?.abort();
  }, [locale]);

  const run = () => {
    if (!model) return;
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setRequest({ pending: true });
    requestMoveReason(symbol, { model, locale, regenerate: Boolean(result) }, next.signal)
      .then((data) => {
        if (next.signal.aborted) return;
        setResult(data);
        setRequest({ pending: false });
      })
      .catch((failure) => {
        if (!next.signal.aborted)
          setRequest({
            pending: false,
            error: failure instanceof Error ? failure.message : "ai_unavailable",
          });
      });
  };

  const errors: Record<string, string> = {
    ai_not_configured: c(
      "Add an API key for the selected model first.",
      "请先为所选模型配置 API Key。",
    ),
    ai_key_rejected: c(
      "The provider rejected this API key. Check it in Settings.",
      "服务商拒绝了这个 API Key，请到设置中检查。",
    ),
    ai_rate_limited: c(
      "Too many AI analyses in a short time. Try again in a few minutes.",
      "短时间内 AI 分析次数过多，请几分钟后再试。",
    ),
    move_unavailable: c(
      "There is no price change to explain for this stock right now.",
      "暂时没有这只股票的涨跌数据。",
    ),
    ai_answer_invalid: c(
      "The model's answer had no usable source, so it is not shown. Try again or choose another model.",
      "模型的回答没有可用来源，所以没有显示。请重试或换一个模型。",
    ),
    ai_analysis_timeout: c(
      "The model took too long. Try again or choose a faster model.",
      "模型响应超时，请重试或换一个更快的模型。",
    ),
    Unauthorized: c("Sign in to use AI analysis.", "请登录后使用 AI 分析。"),
  };
  const intl = locale === "zh" ? "zh-CN" : "en-US";
  const moves: [string, number | null][] = result
    ? [
        [symbol, result.change_percent],
        [c("S&P 500", "标普 500"), result.sp500_change_percent],
        ...(result.industry
          ? [
              [c("Industry average", "行业平均"), result.industry_change_percent] as [
                string,
                number | null,
              ],
            ]
          : []),
      ]
    : [];

  return (
    <Card id="move-reason" className="mt-3 max-w-3xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={model}
          onValueChange={setChosen}
          onOpenChange={(opened) => {
            if (opened) void refreshProviders();
          }}
          disabled={providersLoading || request.pending}
        >
          <SelectTrigger
            className="h-9 w-full min-w-0 sm:w-56"
            aria-label={c("Select an AI model", "选择 AI 模型")}
          >
            <SelectValue placeholder={c("Select a model", "选择模型")} />
          </SelectTrigger>
          <SelectContent>
            {MODEL_CONFIGS.map((item) => (
              <SelectItem
                key={item.id}
                value={item.id}
                disabled={!availableProviders?.includes(PROVIDER_NAME_TO_ID[item.provider])}
              >
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" className="h-9" disabled={!model || request.pending} onClick={run}>
          {request.pending
            ? c("Reading news…", "正在读新闻…")
            : result
              ? c("Ask again", "重新查找")
              : c("Find the reason", "查找原因")}
        </Button>
        <InfoTip label={c("About the reason", "涨跌原因说明")}>
          {c(
            "Your model reads news published since the previous close and names a cause only when an article states it. Each answer links to its articles.",
            "由你选择的模型阅读上一交易日收盘后的新闻，只有报道写明原因才会给出答案，并附上来源链接。",
          )}
        </InfoTip>
      </div>
      {!providersLoading && !eligible.length ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {c("No API key configured yet.", "还没有配置 API Key。")}{" "}
          <Link href="/dashboard/settings?tab=api-keys" className="underline underline-offset-4">
            {c("Add one in Settings", "前往设置添加")}
          </Link>
        </p>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">
          {c("Your API key pays for each request.", "每次查找使用你的 API Key 计费。")}
        </p>
      )}
      {request.error && (
        <p role="alert" className="mt-3 text-sm">
          {errors[request.error] ??
            c(
              "AI analysis is unavailable right now. Try again shortly.",
              "AI 分析暂时不可用，请稍后重试。",
            )}
        </p>
      )}
      <div aria-live="polite">
        {result && (
          <div className={request.pending ? "mt-4 opacity-50" : "mt-4"}>
            <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
              <time dateTime={result.session}>
                {new Date(`${result.session}T12:00:00Z`).toLocaleDateString(intl, {
                  timeZone: "UTC",
                  month: "short",
                  day: "numeric",
                  weekday: "short",
                })}
              </time>
              {moves.map(([label, value]) => (
                <span key={label}>
                  {label} <Change value={value} />
                </span>
              ))}
            </p>
            <p className="mt-2 text-sm leading-7">
              {result.found
                ? result.reason
                : result.articles_read
                  ? c(
                      `None of the ${result.articles_read} articles since the previous close states a reason.`,
                      `上一交易日收盘后的 ${result.articles_read} 篇新闻里，没有报道写明原因。`,
                    )
                  : c(
                      "There is no news since the previous close, so no model was called.",
                      "上一交易日收盘后没有相关新闻，这次没有调用模型。",
                    )}
            </p>
            {result.sources.length > 0 && (
              <ul
                aria-label={c("Sources", "来源")}
                className="mt-2 space-y-1.5 text-xs leading-5 text-muted-foreground"
              >
                {result.sources.map((source) => (
                  <li key={source.link}>
                    <a
                      href={source.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
                    >
                      {source.title}
                    </a>{" "}
                    {source.publisher && `· ${source.publisher} `}·{" "}
                    <time dateTime={source.published}>
                      {new Date(source.published).toLocaleString(intl, {
                        timeZone: "America/New_York",
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZoneName: "short",
                      })}
                    </time>
                  </li>
                ))}
              </ul>
            )}
            {result.found && (
              <p className="mt-3 text-xs text-muted-foreground">
                {c(
                  "Written by AI. Check it against the articles. Not investment advice.",
                  "由 AI 生成，请对照原文核实，不构成投资建议。",
                )}
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
