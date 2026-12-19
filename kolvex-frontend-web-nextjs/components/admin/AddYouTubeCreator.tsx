"use client";

import { useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import CreatorAvatar from "@/components/youtube/CreatorAvatar";
import { splitChannels } from "@/lib/youtubeChannelInput";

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
/** One pasted channel. Without a preview or an error it is still being looked up. */
interface Row {
  input: string;
  preview?: Preview;
  error?: string;
}

const MAX_BATCH = 20;
const PREVIEWS_AT_ONCE = 4;
/** Server setup problems: every other channel would fail the same way. */
const SETUP_ERRORS = ["not_configured", "missing_config", "worker_update"];

async function post(action: "creator" | "creator-preview", body: unknown) {
  const response = await fetch("/api/admin/youtube-auto-import?action=" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  return response.ok ? { data } : { code: String(data.code ?? "") };
}

export default function AddYouTubeCreator({ onQueued }: { onQueued: () => void }) {
  const c = useCopy();
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(10);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [queued, setQueued] = useState<string[]>([]);

  const channels = splitChannels(text);
  const ready = rows.filter((row) => row.preview?.videos.length);
  const videoCount = ready.reduce((sum, row) => sum + (row.preview?.videos.length ?? 0), 0);

  function reset() {
    setRows([]);
    setError("");
    setQueued([]);
  }
  function describe(code: string) {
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
      selection_changed: c(
        "Uploads changed. Review the updated list and confirm again.",
        "视频清单已变化并更新，请核对后再次确认。",
      ),
      creator_queued: c(
        "This creator is already queued or importing.",
        "该博主已在排队或导入中，请等它结束后重试。",
      ),
    };
    return (
      messages[code] ??
      c(
        "Request failed. Check your admin session and try again.",
        "请求失败，请检查管理员登录状态和 YouTube 服务后重试。",
      )
    );
  }

  async function previewAll() {
    const next: Row[] = channels.map((input) => ({ input }));
    setRows([...next]);
    let setupError = "";
    let index = 0;
    async function lookUp() {
      while (index < next.length && !setupError) {
        const i = index++;
        const { input } = next[i];
        try {
          const { data, code } = await post("creator-preview", { channel: input, limit });
          if (code && SETUP_ERRORS.includes(code)) setupError = code;
          next[i] = data ? { input, preview: data } : { input, error: describe(code ?? "") };
        } catch {
          next[i] = { input, error: describe("") };
        }
        setRows([...next]);
      }
    }
    await Promise.all(Array.from({ length: PREVIEWS_AT_ONCE }, lookUp));
    if (setupError) {
      setRows([]);
      setError(describe(setupError));
      return;
    }
    // A link and a handle can name the same channel.
    const seen = new Set<string>();
    setRows(
      next.filter(({ preview }) => {
        if (!preview) return true;
        if (seen.has(preview.channel_id)) return false;
        seen.add(preview.channel_id);
        return true;
      }),
    );
  }

  /** Queue one run per creator. Creators that could not be queued stay listed with the reason. */
  async function importAll() {
    const done: string[] = [];
    let left = rows.filter((row) => row.error || row.preview?.videos.length);
    for (const row of ready) {
      const preview = row.preview!;
      try {
        const { code } = await post("creator", {
          channel: preview.channel_id,
          existing: preview.existing,
          limit,
          video_ids: preview.videos.map((v) => v.video_id),
          follow: preview.follow,
        });
        if (code === undefined) {
          done.push(preview.channel_title);
          left = left.filter((item) => item !== row);
          setRows(left);
          continue;
        }
        if (SETUP_ERRORS.includes(code)) {
          setError(describe(code));
          break;
        }
        let updated: Row = { ...row, error: describe(code) };
        if (code === "selection_changed") {
          const { data } = await post("creator-preview", { channel: preview.channel_id, limit });
          updated = data
            ? { ...updated, preview: { ...data, follow: preview.follow } }
            : { input: row.input, error: describe("") };
        }
        left = left.map((item) => (item === row ? updated : item));
        setRows(left);
      } catch {
        setError(
          c(
            "Connection failed. Check recent runs before retrying.",
            "连接失败，请先查看下方运行记录再重试。",
          ),
        );
        break;
      }
    }
    setQueued(done);
    setRows(left);
    setText(left.map((row) => row.input).join("\n"));
    onQueued();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !channels.length || (rows.length && !ready.length)) return;
    setError("");
    setQueued([]);
    if (!rows.length && channels.length > MAX_BATCH) {
      setError(
        c(`Add at most ${MAX_BATCH} channels at a time.`, `一次最多添加 ${MAX_BATCH} 个频道。`),
      );
      return;
    }
    setBusy(true);
    try {
      await (rows.length ? importAll() : previewAll());
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-4">
      <h2 className="text-xl font-semibold">{c("Add YouTube creators", "添加 YouTube 博主")}</h2>
      <Textarea
        aria-label={c("YouTube channels", "YouTube 频道")}
        placeholder={c(
          "Channel URL, @handle or channel ID — one per line, or separated by commas",
          "频道链接、@用户名或频道 ID，每行一个，或用逗号分隔",
        )}
        rows={3}
        value={text}
        disabled={busy}
        maxLength={8000}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          reset();
          setText(e.target.value);
        }}
      />
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label={c("Recent uploads per creator", "每位博主最近视频")}
      >
        <span className="mr-1 text-sm text-muted-foreground">
          {c("Recent uploads per creator", "每位博主最近视频")}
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
      {rows.length > 0 && (
        <ul
          aria-label={c("Creators to add", "待添加的博主")}
          className="divide-y divide-border rounded-2xl border border-border bg-card"
        >
          {rows.map((row) => (
            <CreatorRow
              key={row.input}
              row={row}
              busy={busy}
              onFollow={(follow) =>
                setRows((current) =>
                  current.map((item) =>
                    item.input === row.input && item.preview
                      ? { ...item, preview: { ...item.preview, follow } }
                      : item,
                  ),
                )
              }
              onRemove={() => {
                const left = rows.filter((item) => item !== row);
                setRows(left);
                setText(left.map((item) => item.input).join("\n"));
              }}
            />
          ))}
        </ul>
      )}
      {ready.length > 0 && (
        <p className="text-xs leading-5 text-muted-foreground">
          {c(
            "DeepSeek analysis incurs charges. Imported results are public.",
            "导入会调用 DeepSeek 并产生费用，结果对所有用户可见。",
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}
      {queued.length > 0 && (
        <p role="status" className="break-words text-sm">
          {queued.join(c(", ", "、"))} ·{" "}
          {c("Queued. See progress below.", "已排队，可在下方查看进度。")}
        </p>
      )}
      {(!rows.length || busy || ready.length > 0) && (
        <Button type="submit" disabled={busy || !channels.length}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {ready.length && !rows.some((row) => !row.preview && !row.error)
            ? ready.length > 1
              ? c(
                  `Import ${videoCount} videos from ${ready.length} creators`,
                  `确认导入 ${ready.length} 位博主的 ${videoCount} 个视频`,
                )
              : c(`Import ${videoCount} videos`, `确认导入 ${videoCount} 个视频`)
            : channels.length > 1
              ? c(`Preview ${channels.length} channels`, `识别 ${channels.length} 个频道`)
              : c("Preview channel", "识别频道")}
        </Button>
      )}
    </form>
  );
}

function CreatorRow({
  row: { input, preview, error },
  busy,
  onFollow,
  onRemove,
}: {
  row: Row;
  busy: boolean;
  onFollow: (follow: boolean) => void;
  onRemove: () => void;
}) {
  const c = useCopy();
  const count = preview?.videos.length ?? 0;
  const name = preview?.channel_title ?? input;
  return (
    <li className="flex items-start gap-3 px-4 py-3 text-sm">
      {preview && <CreatorAvatar name={name} avatarUrl={preview.channel_avatar_url} />}
      <div className="min-w-0 flex-1 space-y-1 break-words">
        {preview ? (
          <a
            href={preview.channel_url}
            target="_blank"
            rel="noreferrer"
            className="font-semibold hover:underline"
          >
            {name} {preview.channel_handle}
          </a>
        ) : (
          <p className="break-all font-semibold">{input}</p>
        )}
        {preview ? (
          <p className="text-muted-foreground">
            {preview.existing && c("Already added · ", "已收录 · ")}
            {count
              ? c(`${count} videos to import`, `可导入 ${count} 个视频`)
              : c("No new public videos in this selection.", "所选范围内没有可导入的新视频。")}
          </p>
        ) : (
          !error && (
            <p role="status" className="text-muted-foreground">
              <Loader2 className="mr-1.5 inline size-3.5 animate-spin" />
              {c("Looking up", "正在识别")}
            </p>
          )
        )}
        {error && (
          <p role="alert" className="text-negative">
            {error}
          </p>
        )}
        {preview && count > 0 && (
          <>
            <details>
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
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={preview.follow}
                  disabled={busy}
                  onChange={(e) => onFollow(e.target.checked)}
                />
                {c("Automatically import future uploads", "后续新视频自动导入")}
              </label>
            )}
          </>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={busy}
        aria-label={c(`Remove ${name}`, `移除 ${name}`)}
        onClick={onRemove}
      >
        <X className="size-4" />
      </Button>
    </li>
  );
}
