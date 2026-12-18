"use client";
import { recordGrowth } from "@/lib/growth";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/components/decision/shared";
import { SITE_URL } from "@/lib/seo";
import type { publicTrends } from "@/lib/publicTrends";

export function TrendShare({ heat }: { heat: ReturnType<typeof publicTrends>["heat"] }) {
  const c = useCopy();
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  const title = c("Most discussed stocks", "美股热议榜");
  const range = `${heat[0].from} — ${heat[0].to} (ET)`;
  const source = c("YouTube opinions tracked by Kolvex", "Kolvex 收录的 YouTube 博主观点");
  const count = (n: number) => c(`${n} opinions`, `${n} 条观点`);
  const draft = [
    title,
    range,
    ...heat.map((v, i) => `${i + 1}. ${v.ticker}  ${count(v.recent)}`),
    source,
    SITE_URL + "/social/trends?utm_source=share&utm_medium=copy",
  ].join("\n");
  function download() {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error();
      const styles = getComputedStyle(document.documentElement);
      const color = (token: string) => `rgb(${styles.getPropertyValue("--" + token)})`;
      ctx.fillStyle = color("background");
      ctx.fillRect(0, 0, 1080, 1350);
      function line(value: string, y: number, size: number, token = "foreground", right = false) {
        if (!ctx) return;
        ctx.fillStyle = color(token);
        ctx.font = `600 ${size}px system-ui, sans-serif`;
        ctx.textAlign = right ? "right" : "left";
        ctx.fillText(value, right ? 1000 : 80, y, right ? 330 : 920);
      }
      line("Kolvex", 118, 50, "positive");
      line(title, 258, 84);
      line(range, 335, 40, "muted-foreground");
      heat.forEach((v, i) => {
        const y = 500 + i * 138;
        line(String(i + 1).padStart(2, "0"), y, 40, "positive");
        ctx.fillStyle = color("foreground");
        ctx.font = "bold 64px system-ui";
        ctx.textAlign = "left";
        ctx.fillText(v.ticker, 198, y, 450);
        line(count(v.recent), y, 46, "foreground", true);
      });
      line(source, 1210, 36, "muted-foreground");
      line("kolvex.app/social/trends", 1270, 36);
      const a = document.createElement("a");
      a.download = `kolvex-${heat[0].to}.png`;
      a.href = canvas.toDataURL();
      a.click();
      recordGrowth("download");
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Button
        variant="outline"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(draft);
            setStatus("copied");
            recordGrowth("share");
          } catch {
            setStatus("error");
          }
        }}
      >
        {c("Copy post", "复制榜单文案")}
      </Button>
      <Button variant="outline" size="sm" onClick={download}>
        {c("Download PNG", "下载分享图")}
      </Button>
      <span role="status" className="text-sm text-muted-foreground">
        {status === "copied"
          ? c("Copied", "已复制")
          : status === "error"
            ? c("Could not share. Please try again.", "操作失败，请重试。")
            : ""}
      </span>
    </div>
  );
}
