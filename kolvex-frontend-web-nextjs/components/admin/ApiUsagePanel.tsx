"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { ReportSection } from "@/components/admin/GrowthBlocks";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import { ListCard, ListEmptyState } from "@/components/ui/list-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SettingsGroup, SettingsRow } from "@/components/ui/settings-group";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import {
  errorLabel,
  featureLabel,
  formatYuan,
  inputTokens,
  userLabel,
  type UsageEvents,
  type UsageSummary,
} from "@/lib/llmUsage";
import { cn } from "@/lib/utils";

type Days = "1" | "7" | "30";
type Filter = { userId?: string; feature?: string };

async function load<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (response.ok && data) return data;
  throw Object.assign(new Error("usage_failed"), {
    status: response.status,
    detail: data?.detail,
  });
}

const cacheOptions = { ttl: 30_000, maxAge: 5 * 60_000 };
const count = (value: number) => value.toLocaleString("en-US");

export default function ApiUsagePanel({ adminId }: { adminId: string }) {
  const c = useCopy();
  const [days, setDays] = useState<Days>("7");
  const [filter, setFilter] = useState<Filter>({});
  const { data, loading, refreshing, error, refresh } = useCachedResource<UsageSummary>(
    `admin-llm-usage:${adminId}:${days}`,
    (signal) => load(`/api/admin/llm-usage?days=${days}`, signal),
    cacheOptions,
  );
  const missing = (error as { detail?: string } | null)?.detail === "tables_missing";

  const failure = (
    <ListEmptyState
      alert
      title={
        missing
          ? c("The usage log table does not exist yet.", "用量记录表还没有创建。")
          : c("API usage failed to load.", "API 用量加载失败。")
      }
      description={
        missing
          ? c(
              "Apply migration 20261228090000_llm_usage_events.sql first.",
              "请先应用迁移 20261228090000_llm_usage_events.sql。",
            )
          : undefined
      }
      action={
        <Button variant="outline" size="sm" onClick={refresh}>
          {c("Retry", "重试")}
        </Button>
      }
    />
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label={c("Period", "时间范围")}
          semantics="radio"
          size="sm"
          value={days}
          onChange={setDays}
          options={[
            { value: "1", label: c("24 hours", "24 小时") },
            { value: "7", label: c("7 days", "7 天") },
            { value: "30", label: c("30 days", "30 天") },
          ]}
        />
        <Button variant="outline" size="sm" disabled={refreshing} onClick={refresh}>
          {refreshing ? c("Refreshing…", "刷新中…") : c("Refresh", "刷新")}
        </Button>
      </div>

      {loading ? (
        <ContentLoading label={c("Loading API usage…", "正在读取 API 用量…")}>
          <Skeleton className="h-96 rounded-3xl" />
        </ContentLoading>
      ) : !data ? (
        <ListCard>{failure}</ListCard>
      ) : (
        <>
          {Boolean(error) && (
            <p role="alert" className="text-sm text-negative">
              {c("Refresh failed; showing earlier figures.", "刷新失败，显示的是之前的数据。")}
            </p>
          )}
          <Overview data={data} />
          <div className="grid gap-8 lg:grid-cols-2">
            <Breakdown
              title={c("By user", "按用户")}
              rows={data.users.map((user) => ({
                ...user,
                id: user.user_id ?? "system",
                label: c(...userLabel(user)),
              }))}
              selected={filter.userId}
              onSelect={(userId) => setFilter((previous) => ({ ...previous, userId }))}
            />
            <Breakdown
              title={c("By feature", "按功能")}
              rows={data.features.map((row) => ({
                ...row,
                id: row.feature,
                label: c(...featureLabel(row.feature)),
              }))}
              selected={filter.feature}
              onSelect={(feature) => setFilter((previous) => ({ ...previous, feature }))}
            />
          </div>
          <Events
            key={`${days}:${filter.userId}:${filter.feature}`}
            adminId={adminId}
            days={days}
            filter={filter}
            users={data.users}
            onClear={() => setFilter({})}
          />
        </>
      )}
    </div>
  );
}

function Overview({ data }: { data: UsageSummary }) {
  const c = useCopy();
  const { total } = data;
  const figure = "figure text-base font-semibold text-foreground";
  return (
    <SettingsGroup label={c("Overview", "概览")}>
      <SettingsRow label={c("Estimated cost", "估算费用")}>
        <span>
          <span className={figure}>{formatYuan(total.cost_micro_yuan)}</span>
          <span className="block text-xs">
            {c(
              "At DeepSeek's listed prices; the DeepSeek bill is final",
              "按 DeepSeek 官方标价估算，以 DeepSeek 账单为准",
            )}
            {total.unpriced_calls > 0 &&
              c(
                ` · ${count(total.unpriced_calls)} calls of unknown cost not included`,
                ` · 另有 ${count(total.unpriced_calls)} 次费用未知，未计入`,
              )}
          </span>
        </span>
      </SettingsRow>
      <SettingsRow label={c("Calls", "调用次数")}>
        <span>
          <span className={figure}>{count(total.calls)}</span>
          <span className="block text-xs">
            {c(
              `${count(total.failed)} failed · ${count(total.own_key_calls)} on users' own keys`,
              `失败 ${count(total.failed)} 次 · 用户自己的 Key ${count(total.own_key_calls)} 次`,
            )}
          </span>
        </span>
      </SettingsRow>
      <SettingsRow label="Token">
        <span>
          <span className={figure}>
            {count(total.cache_hit_tokens + total.cache_miss_tokens + total.output_tokens)}
          </span>
          <span className="block text-xs">
            {c(
              `Input ${count(total.cache_hit_tokens + total.cache_miss_tokens)} (cached ${count(total.cache_hit_tokens)}) · output ${count(total.output_tokens)}`,
              `输入 ${count(total.cache_hit_tokens + total.cache_miss_tokens)}（缓存命中 ${count(total.cache_hit_tokens)}）· 输出 ${count(total.output_tokens)}`,
            )}
          </span>
        </span>
      </SettingsRow>
      {data.models.map((row) => (
        <SettingsRow
          key={row.model}
          label={<span className="break-all font-mono text-[0.8125rem]">{row.model}</span>}
        >
          <span className="figure">
            {formatYuan(row.cost_micro_yuan)} · {count(row.calls)} {c("calls", "次")}
          </span>
        </SettingsRow>
      ))}
    </SettingsGroup>
  );
}

type BreakdownRow = {
  id: string;
  label: string;
  calls: number;
  failed: number;
  cost_micro_yuan: number;
  cache_hit_tokens: number;
  cache_miss_tokens: number;
  output_tokens: number;
};

/** Ranked by cost. Choosing a row filters the call list below; choosing it again clears it. */
function Breakdown({
  title,
  rows,
  selected,
  onSelect,
}: {
  title: string;
  rows: BreakdownRow[];
  selected?: string;
  onSelect: (id: string | undefined) => void;
}) {
  const c = useCopy();
  return (
    <ReportSection
      title={title}
      meta={rows.length > 0 && c("Select to filter the calls", "点选可筛选下方明细")}
    >
      {!rows.length ? (
        <ListEmptyState title={c("No calls in this period.", "这段时间没有调用。")} />
      ) : (
        <ul className="max-h-[28rem] overflow-y-auto overscroll-contain">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                aria-pressed={selected === row.id}
                onClick={() => onSelect(selected === row.id ? undefined : row.id)}
                className={cn(
                  "flex min-h-11 w-full items-center justify-between gap-4 rounded-2xl px-3 py-2 text-left text-sm transition-colors hover:bg-foreground/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                  selected === row.id && "bg-foreground/[0.08]",
                )}
              >
                <span className="min-w-0">
                  <span className="block break-all font-medium text-foreground">{row.label}</span>
                  <span className="figure block text-xs text-muted-foreground">
                    {c(
                      `${count(row.calls)} calls · ${count(row.cache_hit_tokens + row.cache_miss_tokens + row.output_tokens)} tokens`,
                      `${count(row.calls)} 次 · ${count(row.cache_hit_tokens + row.cache_miss_tokens + row.output_tokens)} token`,
                    )}
                    {row.failed > 0 &&
                      c(` · ${count(row.failed)} failed`, ` · 失败 ${count(row.failed)} 次`)}
                  </span>
                </span>
                <span className="figure shrink-0 font-medium">
                  {formatYuan(row.cost_micro_yuan)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </ReportSection>
  );
}

function Events({
  adminId,
  days,
  filter,
  users,
  onClear,
}: {
  adminId: string;
  days: Days;
  filter: Filter;
  users: UsageSummary["users"];
  onClear: () => void;
}) {
  const c = useCopy();
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ days, page: String(page) });
  if (filter.userId) params.set("user_id", filter.userId);
  if (filter.feature) params.set("feature", filter.feature);
  const { data, loading, error, refresh } = useCachedResource<UsageEvents>(
    `admin-llm-usage-events:${adminId}:${params}`,
    (signal) => load(`/api/admin/llm-usage/events?${params}`, signal),
    cacheOptions,
  );
  // Keep the last page on screen while the next one loads.
  const [shown, setShown] = useState<UsageEvents>();
  useEffect(() => {
    if (data) setShown(data);
  }, [data]);
  const view = data ?? (error ? undefined : shown);

  const names = new Map(users.map((user) => [user.user_id, userLabel(user)]));
  const nameOf = (id: string | null) =>
    c(...(names.get(id) ?? userLabel({ user_id: id, email: null, username: null })));
  const time = new Intl.DateTimeFormat(c("en-US", "zh-CN"), {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const filters = [
    filter.userId && nameOf(filter.userId === "system" ? null : filter.userId),
    filter.feature && c(...featureLabel(filter.feature)),
  ].filter(Boolean);

  return (
    <ReportSection
      title={c("Calls", "调用明细")}
      meta={filters.length ? filters.join(" · ") : c("Newest first", "最新在前")}
      action={
        filters.length > 0 && (
          <Button variant="outline" size="sm" onClick={onClear}>
            <X className="h-4 w-4" aria-hidden />
            {c("Clear filter", "清除筛选")}
          </Button>
        )
      }
    >
      {!view ? (
        loading ? (
          <ContentLoading label={c("Loading calls…", "正在读取明细…")}>
            <Skeleton className="h-64 rounded-2xl" />
          </ContentLoading>
        ) : (
          <ListEmptyState
            alert
            title={c("Calls failed to load.", "调用明细加载失败。")}
            action={
              <Button variant="outline" size="sm" onClick={refresh}>
                {c("Retry", "重试")}
              </Button>
            }
          />
        )
      ) : !view.events.length ? (
        <ListEmptyState title={c("No matching calls.", "没有符合条件的调用。")} />
      ) : (
        <>
          <ul className="divide-y divide-border" aria-busy={!data}>
            {view.events.map((event) => {
              const input = inputTokens(event);
              return (
                <li
                  key={event.id}
                  className="flex items-start justify-between gap-4 px-2 py-2.5 text-sm max-md:px-0"
                >
                  <div className="min-w-0">
                    <p className="break-all font-medium text-foreground">
                      {nameOf(event.user_id)} · {c(...featureLabel(event.feature))}
                    </p>
                    <p className="figure text-xs text-muted-foreground">
                      <time dateTime={event.created_at}>
                        {time.format(new Date(event.created_at))}
                      </time>{" "}
                      · {event.model}
                      {!event.error &&
                        (input === null
                          ? c(" · no token count returned", " · 未返回 token 数")
                          : c(
                              ` · input ${count(input)} · output ${count(event.output_tokens ?? 0)}`,
                              ` · 输入 ${count(input)} · 输出 ${count(event.output_tokens ?? 0)}`,
                            ))}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "figure shrink-0 text-right",
                      event.error ? "text-negative" : "text-foreground",
                    )}
                  >
                    {event.error
                      ? c(...errorLabel(event.error))
                      : event.own_key
                        ? c("Own key", "自己的 Key")
                        : event.cost_micro_yuan === null
                          ? c("Cost unknown", "费用未知")
                          : formatYuan(event.cost_micro_yuan)}
                  </span>
                </li>
              );
            })}
          </ul>
          {(page > 1 || view.has_more) && (
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
              <span className="figure text-sm text-muted-foreground">
                {c(`Page ${page}`, `第 ${page} 页`)}
              </span>
              <span className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!data || page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  {c("Previous", "上一页")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!data || !view.has_more}
                  onClick={() => setPage(page + 1)}
                >
                  {c("Next", "下一页")}
                </Button>
              </span>
            </div>
          )}
        </>
      )}
    </ReportSection>
  );
}
