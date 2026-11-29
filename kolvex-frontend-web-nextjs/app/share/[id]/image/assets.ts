import { readFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { get } from "node:https";
import { basename, join } from "node:path";
import sharp from "sharp";
import { KOLVEX_WORDMARK } from "@/lib/brandAssets";
import type { ContentShare } from "@/lib/contentShare";
import { personShareAvatar } from "@/lib/personUpdates";
import type { PaletteMode } from "@/lib/themePalettes";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_HOSTS = new Set([
  "pbs.twimg.com",
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
  "commons.wikimedia.org",
  "yt3.ggpht.com",
  "yt3.googleusercontent.com",
  "lh3.googleusercontent.com",
]);

function canLoadAvatar(url: URL): boolean {
  return (
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    (AVATAR_HOSTS.has(url.hostname) ||
      (/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname) &&
        url.pathname.startsWith("/storage/v1/object/public/")))
  );
}

async function fetchAvatar(source: string): Promise<Buffer | null> {
  const url = new URL(source);
  if (!canLoadAvatar(url)) return null;
  // Bound the upstream stream before buffering it. HTTPS does not follow redirects.
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get(
      url,
      {
        headers: { "User-Agent": "Kolvex/1.0 (+https://kolvex.app)" },
        signal: AbortSignal.timeout(3000),
      },
      resolve,
    ).once("error", reject);
  });
  if (
    response.statusCode !== 200 ||
    !/^image\/(avif|gif|jpe?g|png|webp)(?:;|$)/i.test(response.headers["content-type"] || "") ||
    Number(response.headers["content-length"]) > MAX_AVATAR_BYTES
  ) {
    response.destroy();
    return null;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    size += chunk.byteLength;
    if (size > MAX_AVATAR_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function pngDataUrl(bytes: Buffer): string {
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

export async function loadWordmark(mode: PaletteMode): Promise<string | null> {
  const asset = mode === "dark" ? KOLVEX_WORDMARK.onDark : KOLVEX_WORDMARK.onLight;
  try {
    return pngDataUrl(await readFile(join(process.cwd(), "public", "brand", basename(asset))));
  } catch {
    return null;
  }
}

export async function loadShareAvatar(share: ContentShare): Promise<string | null> {
  const { author } = share.card;
  if (share.locked || !author?.name) return null;
  const sources = new Set(
    share.kind === "person_update"
      ? [personShareAvatar(share.card), personShareAvatar(share.card, null), author.avatar_url]
      : [author.avatar_url],
  );
  for (const source of sources) {
    if (!source) continue;
    try {
      const bytes =
        share.kind === "person_update" && source.startsWith("/person-updates/")
          ? await readFile(join(process.cwd(), "public", "person-updates", basename(source)))
          : await fetchAvatar(source);
      if (!bytes) continue;
      const avatar = await sharp(bytes, { limitInputPixels: 16_000_000 })
        .resize(144, 144, { fit: "cover" })
        .png()
        .toBuffer();
      return pngDataUrl(avatar);
    } catch {
      continue;
    }
  }
  return null;
}
