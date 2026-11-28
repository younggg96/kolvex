"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import {
  Copy,
  Download,
  Facebook,
  ImageIcon,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  Radio,
  Send,
  Share2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCopy } from "@/components/decision/shared";
import { useTranslation } from "@/lib/i18n";
import {
  SHARE_KIND_LABELS,
  SHARE_POSTER_SIZE,
  shareBody,
  shareEmailLink,
  shareHeadline,
  sharePath,
  shareSocialLinks,
  shareText,
  shareUrl,
  type ContentShare,
  type ShareCard,
  type ShareTarget,
} from "@/lib/contentShare";
import { ShareRequestError, createShare, revokeShare } from "@/lib/contentShareApi";
import { SharedCard } from "./SharedCard";

type Phase = "confirm" | "creating" | "ready" | "error" | "revoked";

const socialIcons = { weibo: Radio, telegram: Send, whatsapp: MessageCircle, facebook: Facebook };
const platformClass =
  "!h-auto min-h-20 w-full flex-col gap-2 !rounded-2xl !px-1 py-2 text-xs text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[rgb(var(--focus))]";
const platformIconClass =
  "flex h-10 w-10 items-center justify-center rounded-full bg-foreground/[0.07] text-foreground";

const canNativeShare = () =>
  typeof navigator !== "undefined" && typeof navigator.share === "function";
function canShareFile(file: File | null) {
  try {
    return Boolean(file && canNativeShare() && navigator.canShare?.({ files: [file] }));
  } catch {
    return false;
  }
}

export interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: ShareTarget;
  /** Private sources (chat) show this local preview and wait for an explicit "Create link". */
  preview?: ShareCard;
  returnFocusRef?: RefObject<HTMLElement>;
}

export function ShareDialog({
  open,
  onOpenChange,
  target,
  preview,
  returnFocusRef,
}: ShareDialogProps) {
  const c = useCopy();
  const { locale } = useTranslation();
  const zh = locale === "zh";
  const linkId = useId();
  const questionId = useId();
  const platformHeadingId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const confirmFirst = target.kind === "chat";
  const [phase, setPhase] = useState<Phase>(confirmFirst ? "confirm" : "creating");
  const [includeQuestion, setIncludeQuestion] = useState(true);
  const [share, setShare] = useState<ContentShare | null>(null);
  const [errorCode, setErrorCode] = useState("");
  const [status, setStatus] = useState("");
  const [tab, setTab] = useState<"link" | "image">("link");
  const [image, setImage] = useState<{ url: string; file: File } | null>(null);
  const [imageError, setImageError] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [imageAttempt, setImageAttempt] = useState(0);
  const hasQuestion = Boolean(
    preview && typeof preview.data.question === "string" && preview.data.question,
  );

  // Reset whenever the dialog opens for a (possibly different) target.
  useEffect(() => {
    if (!open) return;
    setPhase(confirmFirst ? "confirm" : "creating");
    setShare(null);
    setErrorCode("");
    setStatus("");
    setTab("link");
    setImage(null);
    setImageError(false);
    setConfirmRevoke(false);
  }, [open, confirmFirst, target.kind, target.sourceId, target.excerpt]);

  useEffect(() => {
    if (!open || phase !== "creating") return;
    let cancelled = false;
    createShare(target, zh ? "zh" : "en", includeQuestion)
      .then((result) => {
        if (cancelled) return;
        setShare(result);
        setPhase("ready");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setErrorCode(error instanceof ShareRequestError ? error.code : "unavailable");
        setPhase("error");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one request per attempt
  }, [open, phase, attempt]);

  useEffect(() => {
    if (!open || tab !== "image" || !share || image) return;
    const controller = new AbortController();
    setImageError(false);
    fetch(`${sharePath(share.id)}/image`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok || !response.headers.get("content-type")?.startsWith("image/png")) {
          throw new Error("Invalid share image");
        }
        return response.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) return;
        setImage({
          url: URL.createObjectURL(blob),
          file: new File([blob], `kolvex-${share.id}.png`, { type: "image/png" }),
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setImageError(true);
      });
    return () => controller.abort();
  }, [open, tab, share, image, imageAttempt]);

  useEffect(() => {
    if (!image) return;
    return () => URL.revokeObjectURL(image.url);
  }, [image]);

  const link = share
    ? shareUrl(share.id, typeof window === "undefined" ? undefined : window.location.origin)
    : "";
  const headline = share ? shareHeadline(share, zh) : "";
  const text = share ? shareText(share, zh, link) : "";
  const summary =
    share && !share.locked
      ? (share.kind === "options_candidate"
          ? shareBody(share, zh)
          : share.card.summary || shareBody(share, zh)
        ).replace(/\s+/g, " ")
      : "";

  async function copy(value: string, done: string, failure: string) {
    try {
      await navigator.clipboard.writeText(value);
      setStatus(done);
    } catch {
      setStatus(failure);
    }
  }

  async function nativeShare(withImage: boolean) {
    if (!share || busy) return;
    let payload: ShareData =
      withImage && image
        ? { files: [image.file], title: headline, text: link }
        : { title: headline, text: headline, url: link };
    try {
      if (withImage && image && !navigator.canShare?.(payload)) payload = { files: [image.file] };
      const pending = navigator.share(payload);
      setBusy(true);
      setStatus("");
      await pending;
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setStatus(
          withImage
            ? c("Save the image to share it from another app.", "可先保存图片，再从其他应用分享。")
            : c("Copy the link or text to share it.", "可改用复制链接或文案。"),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!share || busy) return;
    setBusy(true);
    try {
      await revokeShare(share.id);
      setPhase("revoked");
    } catch {
      setStatus(c("Could not stop sharing. Please retry.", "停止分享失败，请重试。"));
    } finally {
      setBusy(false);
      setConfirmRevoke(false);
    }
  }

  const errorText: Record<string, string> = {
    excerpt_not_found: c(
      "The selected text could not be matched to this answer. Share the whole answer instead.",
      "所选文字与回答原文对不上，请改为分享整条回答。",
    ),
    not_found: c("This content is no longer available.", "这条内容已不存在。"),
    rate_limited: c(
      "Too many links today. Try again tomorrow.",
      "今天创建的链接太多了，请明天再试。",
    ),
    unauthorized: c("Sign in to create a share link.", "登录后才能创建分享链接。"),
  };

  const shown = share?.card ?? preview;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        layout="sheet"
        showCloseButton={false}
        className="flex max-h-[92dvh] flex-col !bg-card !p-0 motion-reduce:animate-none sm:max-h-[90dvh]"
        onCloseAutoFocus={(event) => {
          if (!returnFocusRef?.current) return;
          event.preventDefault();
          returnFocusRef.current.focus({ preventScroll: true });
        }}
      >
        <DialogHeader className="relative shrink-0 px-6 pb-4 pr-[4.5rem] pt-6 sm:px-8 sm:pr-[4.5rem]">
          <DialogTitle>
            {c("Share", "分享")} · {c(...SHARE_KIND_LABELS[target.kind])}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {c("Create a link, text or image of this content.", "为这条内容生成链接、文案或图片。")}
          </DialogDescription>
          <DialogClose asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={c("Close", "关闭")}
              className="absolute right-3 top-3 !mt-0 h-[44px] w-[44px] bg-muted/70 focus-visible:ring-2 focus-visible:ring-[rgb(var(--focus))] sm:right-5"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
          </DialogClose>
        </DialogHeader>

        {phase !== "ready" && (
          <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] font-sans sm:px-8 sm:pb-6">
            {shown ? (
              <div className="max-h-[36dvh] overflow-y-auto rounded-3xl">
                <SharedCard
                  share={{
                    kind: target.kind,
                    card:
                      phase === "confirm" && !includeQuestion
                        ? { ...shown, data: { ...shown.data, question: "" } }
                        : shown,
                  }}
                  className="p-4 md:p-5"
                />
              </div>
            ) : (
              phase === "creating" && (
                <div
                  role="status"
                  aria-label={c("Creating the link…", "正在生成链接…")}
                  className="space-y-2.5 rounded-3xl border border-border p-5"
                >
                  <Skeleton className="h-4 w-1/3 rounded-md" />
                  <Skeleton className="h-3.5 w-full rounded-md" />
                  <Skeleton className="h-3.5 w-5/6 rounded-md" />
                </div>
              )
            )}

            {phase === "confirm" && (
              <div className="space-y-3">
                {hasQuestion && (
                  <label htmlFor={questionId} className="flex items-center gap-2 text-sm">
                    <input
                      id={questionId}
                      type="checkbox"
                      checked={includeQuestion}
                      onChange={(event) => setIncludeQuestion(event.target.checked)}
                      className="h-4 w-4 accent-positive"
                    />
                    {c("Include my question", "附上我的提问")}
                  </label>
                )}
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {c(
                    "Anyone with the link can read the content above without signing in. Check it holds nothing private, such as your holdings.",
                    "任何拿到链接的人无需登录即可看到上方内容，请确认其中没有持仓等个人信息。",
                  )}
                </p>
                <Button className="w-full gap-2" onClick={() => setPhase("creating")}>
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                  {c("Create share link", "创建分享链接")}
                </Button>
              </div>
            )}

            {phase === "creating" && shown && (
              <p
                role="status"
                className="flex items-center justify-center gap-2 text-sm text-muted-foreground"
              >
                <Loader2
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                {c("Creating the link…", "正在生成链接…")}
              </p>
            )}

            {phase === "error" && (
              <div role="alert" className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {errorText[errorCode] || c("Could not create the link.", "分享链接生成失败。")}
                </p>
                {errorCode === "unauthorized" ? (
                  <Button asChild>
                    <a href="/auth">{c("Sign in", "登录")}</a>
                  </Button>
                ) : (
                  errorCode !== "not_found" &&
                  errorCode !== "excerpt_not_found" && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setAttempt((value) => value + 1);
                        setPhase("creating");
                      }}
                    >
                      {c("Retry", "重试")}
                    </Button>
                  )
                )}
              </div>
            )}

            {phase === "revoked" && (
              <p role="status" className="text-sm text-muted-foreground">
                {c("Sharing stopped. The link no longer opens.", "已停止分享，链接已失效。")}
              </p>
            )}
          </div>
        )}

        {phase === "ready" && share && (
          <Tabs
            value={tab}
            className="flex min-h-0 flex-col font-sans"
            onValueChange={(value) => {
              setTab(value === "image" ? "image" : "link");
              setStatus("");
              if (panelRef.current) panelRef.current.scrollTop = 0;
            }}
          >
            <TabsList
              aria-label={c("Share format", "分享形式")}
              className="mx-6 grid !w-auto shrink-0 grid-cols-2 gap-1 !p-1 sm:mx-8"
            >
              <TabsTrigger value="link" className="!min-h-[44px] gap-2">
                <Link2 className="h-4 w-4" aria-hidden="true" />
                {c("Link & text", "链接与文案")}
              </TabsTrigger>
              <TabsTrigger value="image" className="!min-h-[44px] gap-2">
                <ImageIcon className="h-4 w-4" aria-hidden="true" />
                {c("Image", "图片")}
              </TabsTrigger>
            </TabsList>

            <div
              ref={panelRef}
              className="min-h-0 overflow-y-auto overscroll-contain px-6 pb-5 pt-4 sm:px-8 sm:pt-5"
            >
              <TabsContent value="link" className="space-y-5 motion-reduce:animate-none">
                <div className="min-w-0 space-y-1.5 rounded-2xl bg-muted/60 px-4 py-3.5">
                  <p className="line-clamp-2 break-words text-sm font-semibold leading-snug">
                    {headline}
                  </p>
                  {summary && (
                    <p className="line-clamp-2 break-words text-sm leading-relaxed text-muted-foreground">
                      {summary}
                    </p>
                  )}
                </div>

                <section aria-labelledby={platformHeadingId} className="space-y-2">
                  <h3 id={platformHeadingId} className="text-sm font-semibold">
                    {c("Share to", "分享到")}
                  </h3>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {shareSocialLinks(link, headline).map((platform) => {
                      const Icon = platform.id === "x" ? null : socialIcons[platform.id];
                      return (
                        <Button key={platform.id} variant="ghost" className={platformClass} asChild>
                          <a href={platform.href} target="_blank" rel="noopener noreferrer">
                            <span className={platformIconClass} aria-hidden="true">
                              {Icon ? (
                                <Icon className="h-[1.125rem] w-[1.125rem]" />
                              ) : (
                                <Image
                                  src="/logo/x.svg"
                                  alt=""
                                  width={17}
                                  height={17}
                                  className="dark:invert"
                                  unoptimized
                                />
                              )}
                            </span>
                            {platform.id === "weibo" && !zh ? platform.nameEn : platform.name}
                          </a>
                        </Button>
                      );
                    })}
                    <Button variant="ghost" className={platformClass} asChild>
                      <a href={shareEmailLink(headline, text)}>
                        <span className={platformIconClass} aria-hidden="true">
                          <Mail className="h-[1.125rem] w-[1.125rem]" />
                        </span>
                        {c("Email", "邮件")}
                      </a>
                    </Button>
                  </div>
                </section>

                <div className="space-y-3 border-t border-border pt-4">
                  <label htmlFor={linkId} className="block text-sm font-semibold">
                    {c("Share link", "分享链接")}
                  </label>
                  <div className="flex items-center gap-2.5">
                    <Input
                      id={linkId}
                      readOnly
                      value={link}
                      onFocus={(event) => event.currentTarget.select()}
                      className="h-[44px] min-w-0 truncate"
                    />
                    <Button
                      className="min-h-[44px] gap-1.5 !px-4"
                      onClick={() =>
                        void copy(
                          link,
                          c("Link copied.", "链接已复制。"),
                          c("Select the link and copy it manually.", "请手动选中链接复制。"),
                        )
                      }
                    >
                      <Link2 className="h-4 w-4" aria-hidden="true" />
                      {c("Copy", "复制")}
                    </Button>
                  </div>
                  {share.visibility === "signed_in" && (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {c(
                        "Options data is licensed to signed-in users: recipients sign in to read the details.",
                        "期权数据仅授权给登录用户：接收者需登录 Kolvex 才能看到详情。",
                      )}
                    </p>
                  )}
                  <div className="flex gap-2.5">
                    <Button
                      variant="outline"
                      className="min-h-[44px] min-w-0 flex-1 !px-3"
                      onClick={() =>
                        void copy(
                          text,
                          c("Text copied with link.", "文案和链接已复制。"),
                          c(
                            "Could not copy the text. Try copying the link.",
                            "复制文案失败，请尝试复制链接。",
                          ),
                        )
                      }
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      {c("Copy text with link", "复制文案（含链接）")}
                    </Button>
                    {canNativeShare() && (
                      <Button
                        variant="outline"
                        className="min-h-[44px] !px-3 sm:!px-5"
                        disabled={busy}
                        onClick={() => void nativeShare(false)}
                      >
                        <Share2 className="h-4 w-4" aria-hidden="true" />
                        {c("More apps", "更多应用")}
                      </Button>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {c(
                      "Paste the copied text into WeChat or Xiaohongshu.",
                      "可将复制的文案粘贴到微信或小红书。",
                    )}
                  </p>
                </div>
              </TabsContent>

              <TabsContent value="image" className="motion-reduce:animate-none">
                <figure className="flex w-full justify-center rounded-3xl bg-muted/60 p-3 sm:p-4">
                  <div className="flex aspect-[4/5] w-full max-w-[min(19rem,42dvh)] flex-col items-center justify-center gap-3 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                    {image ? (
                      // eslint-disable-next-line @next/next/no-img-element -- generated PNG blob
                      <img
                        src={image.url}
                        {...SHARE_POSTER_SIZE}
                        alt={headline}
                        className="h-full w-full object-contain"
                      />
                    ) : imageError ? (
                      <>
                        <p role="alert" className="px-4 text-center text-sm text-muted-foreground">
                          {c("The image could not be generated.", "图片生成失败。")}
                        </p>
                        <Button
                          variant="outline"
                          onClick={() => setImageAttempt((value) => value + 1)}
                        >
                          {c("Retry", "重试")}
                        </Button>
                      </>
                    ) : (
                      <p
                        role="status"
                        className="flex items-center gap-2 px-3 text-sm text-muted-foreground"
                      >
                        <Loader2
                          className="h-4 w-4 animate-spin motion-reduce:animate-none"
                          aria-hidden="true"
                        />
                        {c("Generating the image…", "正在生成图片…")}
                      </p>
                    )}
                  </div>
                </figure>
              </TabsContent>
            </div>

            <div className="mx-6 shrink-0 border-t border-border pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 sm:mx-8 sm:pb-3">
              {tab === "image" && image && (
                <div className="flex flex-wrap gap-2.5 pb-2 pt-3">
                  <Button asChild className="min-h-[44px] flex-1">
                    <a href={image.url} download={image.file.name}>
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {c("Save image", "保存图片")}
                    </a>
                  </Button>
                  {canShareFile(image.file) && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => void nativeShare(true)}
                      className="min-h-[44px] flex-1"
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      {c("Share image", "分享图片")}
                    </Button>
                  )}
                </div>
              )}
              <p
                role="status"
                className={
                  status ? "pt-2 text-xs leading-relaxed text-muted-foreground" : "sr-only"
                }
              >
                {status}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                {confirmRevoke ? (
                  <>
                    <span className="py-2 text-xs text-muted-foreground">
                      {c("The link will stop working for everyone.", "链接会对所有人失效。")}
                    </span>
                    <span className="flex gap-2">
                      <Button variant="ghost" onClick={() => setConfirmRevoke(false)}>
                        {c("Keep", "保留")}
                      </Button>
                      <Button variant="destructive" disabled={busy} onClick={() => void revoke()}>
                        {c("Stop sharing", "停止分享")}
                      </Button>
                    </span>
                  </>
                ) : (
                  <Button
                    variant="ghost"
                    className="-ml-3 min-h-[44px] !px-3 text-xs"
                    onClick={() => setConfirmRevoke(true)}
                  >
                    {c("Stop sharing", "停止分享")}
                  </Button>
                )}
              </div>
            </div>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
