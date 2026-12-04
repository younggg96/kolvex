"use client";

import { useEffect, useState } from "react";
import { GitCompareArrows } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ListRowsSkeleton } from "@/components/ui/content-loading";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCopy } from "@/components/decision/shared";
import { useTranslation } from "@/lib/i18n";
import { getRun, type ResearchRun, type WorkspaceDetail } from "@/lib/researchWorkspaceApi";
import { compareResearchRuns } from "@/lib/researchRunComparison";
import { ResearchMarkdown, StanceText, formatRunTime } from "./parts";

export function ResearchRunComparison({
  current,
  history,
  symbols,
}: {
  current: ResearchRun;
  history: WorkspaceDetail["runs"];
  symbols: string[];
}) {
  const c = useCopy();
  const { locale } = useTranslation();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState("");
  const [retry, setRetry] = useState(0);
  const [resource, setResource] = useState<{ id: string; run: ResearchRun | null }>();
  const available = history.filter(
    (run) =>
      run.id !== current.id &&
      Date.parse(run.started_at) < Date.parse(current.started_at) &&
      (run.status === "completed" || run.status === "partial"),
  );
  const id = available.find((run) => run.id === choice)?.id ?? available[0]?.id;
  useEffect(() => {
    if (!open || !id) return;
    const controller = new AbortController();
    void getRun(id, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted)
          setResource({ id, run: result.workspace_id === current.workspace_id ? result : null });
      },
      () => {
        if (!controller.signal.aborted) setResource({ id, run: null });
      },
    );
    return () => controller.abort();
  }, [open, id, retry, current.workspace_id]);
  if (!current.synthesis || !id || !["completed", "partial"].includes(current.status)) return null;
  const response = resource?.id === id ? resource : undefined;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setResource(undefined);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          <GitCompareArrows className="size-4" aria-hidden="true" />
          {c("Compare research rounds", "对比研究轮次")}
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{c("Research updates", "研究更新对比")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-1">
          <label htmlFor="comparison-round" className="text-sm font-medium">
            {c("Earlier round", "对照轮次")}
          </label>
          <Select
            value={id}
            onValueChange={(value) => {
              setResource(undefined);
              setChoice(value);
            }}
          >
            <SelectTrigger id="comparison-round" className="min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {available.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {formatRunTime(item.started_at, locale)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!response ? (
          <ListRowsSkeleton rows={3} />
        ) : !response.run ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
            {c("Could not load the earlier round.", "无法加载对照轮次。")}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setResource(undefined);
                setRetry((value) => value + 1);
              }}
            >
              {c("Retry", "重试")}
            </Button>
          </div>
        ) : (
          <ComparisonBody earlier={response.run} current={current} symbols={symbols} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ComparisonBody({
  earlier,
  current,
  symbols,
}: {
  earlier: ResearchRun;
  current: ResearchRun;
  symbols: string[];
}) {
  const c = useCopy();
  const { locale } = useTranslation();
  const { changedFigures, newSources } = compareResearchRuns(earlier, current);
  return (
    <div className="min-w-0 space-y-5">
      <div className="grid gap-3 rounded-2xl border border-border p-3 sm:grid-cols-2">
        {[earlier, current].map((run, index) => (
          <div key={run.id} className="min-w-0 space-y-1">
            <p className="text-xs text-muted-foreground">
              {index ? c("Current round", "本轮") : c("Earlier round", "对照轮次")} ·{" "}
              {formatRunTime(run.started_at, locale)}
            </p>
            <p className="break-words text-sm font-medium">
              {run.question || c("Workspace research", "工作区研究")}
            </p>
            <div className="flex flex-wrap gap-2">
              <StanceText stance={run.stance} c={c} />
              {run.status === "partial" && (
                <span className="text-xs text-warning">{c("Partial", "部分完成")}</span>
              )}
            </div>
          </div>
        ))}
      </div>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">
          {c("Changes in verified figures", "已校验数字变化")}
        </h3>
        {!!changedFigures.length ? (
          <ul className="divide-y divide-border text-sm">
            {changedFigures.map((figure) => (
              <li
                key={figure.key}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2"
              >
                <span className="min-w-0 break-words text-muted-foreground">{figure.label}</span>
                <span className="figure">
                  {figure.before} → {figure.after}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {c(
              "No changed figures with matching labels and units in both rounds.",
              "两轮暂无口径相同且数值变化的已校验数字。",
            )}
          </p>
        )}
      </section>
      <details
        className="group border-t border-border pt-2"
        open={newSources.length > 0 || undefined}
      >
        <summary className="cursor-pointer py-2 text-sm font-semibold">
          {c(`New source links (${newSources.length})`, `新增出处（${newSources.length}）`)}
        </summary>
        {newSources.length > 0 && (
          <ul className="space-y-2">
            {newSources.map((url) => (
              <li key={url}>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="break-all text-sm underline"
                >
                  {url}
                </a>
              </li>
            ))}
          </ul>
        )}
      </details>
      <details className="group border-t border-border pt-2">
        <summary className="cursor-pointer py-2 text-sm font-semibold">
          {c("Read both conclusions", "查看两轮结论")}
        </summary>
        <div className="grid gap-4 pt-2 sm:grid-cols-2">
          {[earlier, current].map((run, index) => (
            <section key={run.id} className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
              <h3 className="text-sm font-semibold">
                {index ? c("Current round", "本轮") : c("Earlier round", "对照轮次")}
              </h3>
              {run.synthesis ? (
                <ResearchMarkdown symbols={symbols}>{run.synthesis}</ResearchMarkdown>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {c("No saved conclusion.", "暂无已保存的结论。")}
                </p>
              )}
            </section>
          ))}
        </div>
      </details>
    </div>
  );
}
