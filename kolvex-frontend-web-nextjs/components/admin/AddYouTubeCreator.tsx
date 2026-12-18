"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import CreatorAvatar from "@/components/youtube/CreatorAvatar";

interface Preview {
  channel_id: string;
  channel_title: string;
  channel_handle: string | null;
  channel_url: string;
  channel_avatar_url: string | null;
  videos: { video_id: string; title: string }[];
  existing: boolean;
  follow: boolean;
}

export default function AddYouTubeCreator({
  active,
  onQueued,
}: {
  active: boolean;
  onQueued: () => void;
}) {
  const c = useCopy();
  const [channel, setChannel] = useState("");
  const [limit, setLimit] = useState(10);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [follow, setFollow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [queued, setQueued] = useState("");
  function reset() {
    setPreview(null);
    setError("");
    setQueued("");
  }
  const messages: Record<string, string> = {
    invalid_identity: c(
      "Use a channel URL, @handle or UC channel ID.",
      "请输入频道链接、@用户名或 UC 开头的频道 ID。",
    ),
    not_found: c("Channel not found. Check the handle.", "找不到这个频道，请检查用户名。"),
    not_configured: c(
      "Configure YouTube Data API on the server.",
      "请先在后端配置 YouTube Data API。",
    ),
    missing_config: c("Configure the worker and DeepSeek first.", "请先配置采集器和 DeepSeek。"),
    worker_update: c(
      "Start Mac worker v3 or later first.",
      "请先更新并启动 Mac 采集器（v3 或以上）。",
    ),
    selection_changed: c("Uploads changed. Preview again.", "视频清单已变化，请重新识别。"),
    run_in_progress: c(
      "Wait for the current import to finish.",
      "已有导入任务，请等它结束后重试。",
    ),
  };
  const count = preview?.videos.length ?? 0;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !channel.trim() || (preview && (active || !count))) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        "/api/admin/youtube-auto-import?action=" + (preview ? "creator" : "creator-preview"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            preview
              ? {
                  channel: preview.channel_id,
                  existing: preview.existing,
                  limit,
                  video_ids: preview.videos.map((v) => v.video_id),
                  follow,
                }
              : { channel: channel.trim(), limit },
          ),
        },
      );
      const data = await response.json();
      if (!response.ok) {
        if (data.code === "selection_changed") setPreview(null);
        setError(
          messages[data.code] ??
            c(
              "Request failed. Check your admin session and try again.",
              "请求失败，请检查管理员登录状态和 YouTube 服务后重试。",
            ),
        );
      } else if (preview) {
        setQueued(preview.channel_title);
        setPreview(null);
        setChannel("");
        onQueued();
      } else {
        setPreview(data);
        setFollow(data.follow);
      }
    } catch {
      setError(
        c(
          "Connection failed. Check recent runs before retrying.",
          "连接失败，请先查看下方运行记录再重试。",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="max-w-2xl space-y-4">
      <h2 className="text-xl font-semibold">{c("Add YouTube creator", "添加 YouTube 博主")}</h2>
      <SearchInput
        aria-label={c("YouTube channel", "YouTube 频道")}
        placeholder={c("Channel URL, @handle or channel ID", "频道链接、@用户名或频道 ID")}
        containerClassName="w-full"
        value={channel}
        disabled={busy}
        maxLength={300}
        onChange={(e) => {
          reset();
          setChannel(e.target.value);
        }}
      />
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label={c("Recent uploads", "最近视频")}
      >
        <span className="mr-1 text-sm text-muted-foreground">
          {c("Recent uploads", "最近视频")}
        </span>
        {[5, 10, 20, 50].map((n) => (
          <Button
            key={n}
            variant="chip"
            size="chip"
            type="button"
            selected={limit === n}
            aria-pressed={limit === n}
            disabled={busy}
            onClick={() => {
              if (n !== limit) {
                reset();
                setLimit(n);
              }
            }}
          >
            {n}
          </Button>
        ))}
      </div>
      {preview && (
        <>
          <div className="flex items-center gap-3">
            <CreatorAvatar name={preview.channel_title} avatarUrl={preview.channel_avatar_url} />
            <div className="min-w-0 break-words text-sm">
              <a
                href={preview.channel_url}
                target="_blank"
                rel="noreferrer"
                className="font-semibold hover:underline"
              >
                {preview.channel_title} {preview.channel_handle}
              </a>
              <p className="text-muted-foreground">
                {preview.existing && c("Already added · ", "已收录 · ")}
                {count
                  ? c(`${count} videos to import`, `可导入 ${count} 个视频`)
                  : c("No new public videos in this selection.", "所选范围内没有可导入的新视频。")}
              </p>
            </div>
          </div>
          {!!count && (
            <>
              <details className="text-sm">
                <summary className="cursor-pointer">{c("Review videos", "查看视频清单")}</summary>
                <ol className="max-h-52 space-y-2 overflow-auto pt-2">
                  {preview.videos.map((v) => (
                    <li key={v.video_id}>
                      <a
                        className="break-words text-muted-foreground hover:underline"
                        href={"https://www.youtube.com/watch?v=" + v.video_id}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {v.title}
                      </a>
                    </li>
                  ))}
                </ol>
              </details>
              {!preview.existing && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={follow}
                    disabled={busy}
                    onChange={(e) => setFollow(e.target.checked)}
                  />
                  {c("Automatically import future uploads", "后续新视频自动导入")}
                </label>
              )}
              <p className="text-xs leading-5 text-muted-foreground">
                {c(
                  "DeepSeek analysis incurs charges. Imported results are public.",
                  "导入会调用 DeepSeek 并产生费用，结果对所有用户可见。",
                )}{" "}
                {active && messages.run_in_progress}
              </p>
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}
      {queued && (
        <p role="status" className="text-sm">
          {queued} · {c("Queued. See progress below.", "已排队，可在下方查看进度。")}
        </p>
      )}
      {(!preview || count > 0) && (
        <Button type="submit" disabled={busy || !channel.trim() || (!!preview && active)}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {preview
            ? c(`Import ${count} videos`, `确认导入 ${count} 个视频`)
            : c("Preview channel", "识别频道")}
        </Button>
      )}
    </form>
  );
}
