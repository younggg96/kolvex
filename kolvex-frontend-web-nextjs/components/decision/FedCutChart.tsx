"use client";

import { Button } from "@/components/ui/button";
import { ContentLoading } from "@/components/ui/content-loading";
import { ListEmptyState } from "@/components/ui/list-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCachedResource } from "@/hooks/useCachedResource";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { InfoTip } from "@/components/ui/info-tip";
import { getFedWatch, meetingGrid } from "@/lib/fedwatch";
import FedMeetingOddsList from "./FedMeetingOddsList";
import FedRatePathChart from "./FedRatePathChart";
import MarketOddsPanel, { OddsTile } from "./MarketOddsPanel";
import { useCopy } from "./shared";

const SOURCE_URL = "https://www.cmegroup.com/markets/interest-rates/cme-fedwatch-tool.html";

export default function FedCutChart({ toolbar }: { toolbar: HTMLElement | null }) {
  const c = useCopy();
  const resource = useCachedResource("/api/market/fedwatch", getFedWatch, {
    ttl: 60_000,
    timeout: 35_000,
  });
  useVisiblePolling(resource.refresh, 60_000);
  const data = resource.data;
  const probabilities = data?.probabilities;
  const stale = data?.status === "stale" || !!resource.error;
  const locale = c("en-US", "zh-CN");
  const percent = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "percent",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(value / 100);
  const groups = probabilities
    ? [
        { label: c("Cut", "降息"), value: probabilities.cut },
        { label: c("No change", "维持不变"), value: probabilities.unchanged },
        { label: c("Hike", "加息"), value: probabilities.hike },
      ]
    : [];
  const grid = data ? meetingGrid(data) : { columns: [], rows: [] };

  return (
    <MarketOddsPanel
      toolbar={toolbar}
      title={c("Interest rate outlook", "利率走势")}
      summary={
        data?.meeting_date
          ? c(`Decision: ${data.meeting_date}`, `议息决议：${data.meeting_date}`)
          : c("Next FOMC meeting", "下次议息会议")
      }
      info={
        <p>
          {c(
            "Probabilities are implied by CME fed funds futures. They are market pricing, not a Federal Reserve forecast.",
            "概率由 CME 联邦基金期货价格推算，反映市场定价，不是美联储的预测。",
          )}
        </p>
      }
      notice={
        stale && probabilities
          ? c("Data is stale. Check the source timestamp.", "数据已过期，请核对来源时间。")
          : null
      }
      refreshing={resource.refreshing}
      onRefresh={resource.refresh}
      source={{
        name: "CME FedWatch",
        href: SOURCE_URL,
        time: data?.as_of
          ? `${c("Source time: ", "来源时间：")}${new Intl.DateTimeFormat(locale, {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "America/Chicago",
            }).format(new Date(data.as_of))} CT`
          : null,
      }}
    >
      {resource.loading ? (
        <ContentLoading label={c("Loading FedWatch", "正在获取 FedWatch 数据")}>
          {/* Mirrors the loaded body: three odds, cut line, rate path, odds table. */}
          <div className="grid grid-cols-3 gap-1.5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 rounded-xl" />
            ))}
          </div>
          <Skeleton className="mb-4 mt-3 h-5 w-64 max-w-full rounded-md" />
          <div className="mb-4">
            <Skeleton className="h-5 w-28 rounded-md" />
            <Skeleton className="h-48 w-full rounded-xl md:h-56" />
          </div>
          <div className="space-y-0.5">
            <Skeleton className="h-12 w-full rounded-md max-md:h-5 max-md:w-28" />
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <Skeleton key={i} className="h-7 w-full rounded-md max-md:h-[48px]" />
            ))}
          </div>
        </ContentLoading>
      ) : probabilities && data ? (
        <>
          <dl className="grid grid-cols-3 gap-1.5">
            {groups.map(({ label, value }) => (
              <OddsTile key={label} label={label} value={percent(value)} />
            ))}
          </dl>
          <p className="mb-4 mt-3 text-xs leading-5 text-muted-foreground">
            {c(
              `25 bp cut: ${percent(probabilities.cut_25)} · 50+ bp cut: ${percent(probabilities.cut_50_plus)}`,
              `降息 25 基点：${percent(probabilities.cut_25)} · 降息 50+ 基点：${percent(probabilities.cut_50_plus)}`,
            )}
          </p>
          {data.meetings && data.meetings.length > 1 && (
            <section className="mb-4">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                {c("Expected rate path", "利率路径预期")}
                <InfoTip label={c("About the rate path", "利率路径说明")}>
                  {c(
                    "Each point is the probability-weighted midpoint of the target ranges priced by CME fed funds futures for that meeting.",
                    "每个点是 CME 联邦基金期货对该次会议各目标区间的概率，按区间中值加权得到的预期利率。",
                  )}
                </InfoTip>
              </h2>
              <FedRatePathChart meetings={data.meetings} current={data.current_target} />
            </section>
          )}
          <FedMeetingOddsList
            columns={grid.columns}
            rows={grid.rows}
            currentLower={data.current_target?.lower_bp}
            className="md:hidden"
          />
          <div className="-mx-1 overflow-x-auto px-1 max-md:hidden">
            <table className="w-full min-w-[20rem] border-separate border-spacing-0.5 text-xs">
              <caption className="sr-only">
                {c("Target rate probability by meeting", "各次议息会议的目标利率概率")}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="pb-1 pr-2 text-left font-medium text-muted-foreground">
                    {c("Meeting", "会议")}
                  </th>
                  {grid.columns.map((lower) => (
                    <th
                      key={lower}
                      scope="col"
                      className="figure pb-1 text-center font-medium text-muted-foreground"
                    >
                      {(lower / 100).toFixed(2)}–
                      <span className="block">{((lower + 25) / 100).toFixed(2)}%</span>
                      {lower === data.current_target?.lower_bp && (
                        <span className="block font-normal">{c("current", "当前")}</span>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.rows.map((row) => (
                  <tr key={row.meeting_date}>
                    <th
                      scope="row"
                      className="figure whitespace-nowrap py-1 pr-2 text-left font-normal"
                    >
                      {row.meeting_date}
                    </th>
                    {row.cells.map((value, index) => (
                      <td
                        key={grid.columns[index]}
                        className="figure rounded-md px-1 py-1.5 text-center"
                        style={
                          value
                            ? {
                                backgroundColor: `rgb(var(--compare-1) / ${(0.08 + (value / 100) * 0.5).toFixed(2)})`,
                              }
                            : undefined
                        }
                      >
                        {value === null ? (
                          "—"
                        ) : value === 0 ? (
                          <span className="text-muted-foreground">0%</span>
                        ) : (
                          `${value.toFixed(1)}%`
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <ListEmptyState
          title={
            (resource.error as { status?: number } | null)?.status === 401
              ? c("Sign in to view FedWatch data.", "请登录后查看 FedWatch 数据。")
              : c(
                  "FedWatch data is unavailable. Try refreshing.",
                  "FedWatch 数据暂不可用，请重试刷新。",
                )
          }
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={resource.refresh}
              disabled={resource.refreshing}
            >
              {c("Retry", "重试")}
            </Button>
          }
          alert
        />
      )}
    </MarketOddsPanel>
  );
}
