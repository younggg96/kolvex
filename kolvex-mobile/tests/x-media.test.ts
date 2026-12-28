import assert from "node:assert/strict";
import test from "node:test";
import type { XMediaAsset } from "../src/lib/contentTypes";
import { isXVideo, xMediaEntries } from "../src/lib/xMedia";

const asset = (
  kind: XMediaAsset["kind"],
  source_url: string,
  key = `${kind}:${source_url}`,
): XMediaAsset => ({
  key,
  kind,
  url: `https://cdn.test/${key}`,
  source_url,
  alt: "",
});

test("one entry per media link, in link order, matched case-insensitively", () => {
  const photo = "https://x.com/a/status/1/photo/1";
  const clip = "https://x.com/a/status/1/video/1";
  const entries = xMediaEntries(
    [
      asset("video_poster", clip.toUpperCase()),
      asset("image", photo),
      asset("video", clip),
    ],
    [photo, clip],
  );
  assert.equal(entries.length, 2);
  assert.equal(entries[0].source, photo);
  assert.equal(entries[0].asset?.kind, "image");
  assert.equal(entries[1].source, clip);
  assert.equal(entries[1].asset?.kind, "video");
  assert.equal(entries[1].poster?.kind, "video_poster");
});

test("archived files without a listed link still show; links without files stay as links", () => {
  const entries = xMediaEntries(
    [asset("image", "https://x.com/a/status/2/photo/1")],
    ["https://x.com/a/status/2/photo/2"],
  );
  assert.deepEqual(
    entries.map((e) => [e.source, e.asset?.kind]),
    [
      ["https://x.com/a/status/2/photo/2", undefined],
      ["https://x.com/a/status/2/photo/1", "image"],
    ],
  );
  assert.deepEqual(xMediaEntries(undefined, []), []);
});

test("a video is a video asset, a poster, or an X video link", () => {
  const clip = "https://x.com/a/status/3/video/1";
  assert.equal(isXVideo({ source: clip }), true);
  assert.equal(
    isXVideo({
      source: "https://x.com/a/status/3/photo/1",
      poster: asset("video_poster", "p"),
    }),
    true,
  );
  assert.equal(
    isXVideo({
      source: "https://x.com/a/status/3/photo/1",
      asset: asset("image", "i"),
    }),
    false,
  );
});
