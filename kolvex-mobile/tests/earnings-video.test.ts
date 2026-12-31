import test from "node:test";
import assert from "node:assert/strict";
import {
  datedEarnings,
  earningsCloseReaction,
  earningsOpinionPairs,
} from "../src/lib/earningsReview";
import { nativePathFor } from "../src/lib/deepLinks";
import type { ActivityOpinion } from "../src/lib/opinionActivity";
import {
  creatorShareContent,
  selectVideoContent,
  posterPages,
  sourceVideoUrl,
} from "../src/lib/creatorSharing";

test("dated earnings use ET, ignore future releases and keep missing estimates missing", () => {
  const row = {
    date: "2026-12-04T02:00:00Z",
    reported_eps: 0,
    eps_estimate: null,
    surprise_percent: null,
  };
  const reports = datedEarnings(
    {
      earnings_history: [
        {
          quarter: "2026-09-30",
          eps_actual: 5,
          eps_estimate: 4,
          surprise_percent: null,
        },
      ],
      earnings_dates: [
        row,
        { ...row, date: "2026-12-03", eps_estimate: 2 },
        { ...row, date: "2026-12-31" },
        { ...row, date: "2026-12-01", reported_eps: null },
      ],
    },
    "2026-12-10",
  );
  assert.deepEqual(reports, [["2026-12-03", row]]);
  assert.equal(
    nativePathFor(
      "/dashboard/market/test?tab=earnings&earningsReport=2026-12-03",
    ),
    "/stock/TEST?tab=earnings&earningsReport=2026-12-03",
  );
  assert.equal(
    nativePathFor("/dashboard/watchlist?activity=holdings"),
    "/watchlist?activity=holdings",
  );
});
test("reaction excludes the release day and live candles", () => {
  const bars = [
    { date: "2026-12-07", close: 90 },
    { date: "2026-12-04", close: 999 },
    { date: "2026-12-03", close: 100 },
  ];
  assert.equal(earningsCloseReaction(bars, "2026-12-04", "2026-12-07"), null);
  assert.equal(
    earningsCloseReaction(bars, "2026-12-04", "2026-12-08")?.percent.toFixed(2),
    "-10.00",
  );
  // An after-hours report on Friday moves from Friday's close, not Thursday's.
  assert.equal(
    earningsCloseReaction(bars, "2026-12-04", "2026-12-08", "post")?.before.day,
    "2026-12-04",
  );
});
test("opinions keep the latest on each side, prioritize pairs and exclude day zero", () => {
  const item = (d: number, channel_id = "one") =>
    ({ channel_id, opinion_date: "2026-12-" + d }) as ActivityOpinion;
  const pairs = earningsOpinionPairs(
    [
      item(20, "two"),
      item(10),
      item(11),
      item(18),
      item(23),
      item(22),
      item(26),
    ],
    "2026-12-18",
  );
  assert.deepEqual(pairs, [
    ["one", { before: item(11), after: item(23) }],
    ["two", { after: item(20, "two") }],
  ]);
});
test("video selection does not leak excluded opinions or a deselected summary", () => {
  const item = {
    id: "1",
    opinion_date: "2026-12-02",
    ticker: "ONE",
    sentiment: "neutral" as const,
    summary: "first opinion",
    video_summary: "whole video",
  };
  const data = {
    video: {
      video_id: "abcdefghijk",
      video_title: "Title",
      video_url: "https://evil.test",
      opinion_date: item.opinion_date,
    },
    opinions: [
      item,
      { ...item, id: "2", ticker: "TWO", summary: "other opinion" },
    ],
  };
  const share = (ids: string[], summary: boolean) =>
    creatorShareContent(
      { channel_id: "c" },
      selectVideoContent(data, new Set(ids), summary),
      "en",
      "video",
    ).text;
  assert.match(share(["1", "2"], true), /whole video/);
  assert.doesNotMatch(share(["1", "2"], true), /ONE|TWO/);
  assert.doesNotMatch(
    share(["1"], false),
    /whole video|first opinion|evil.test/,
  );
  assert.match(share(["1"], false), /other opinion/);
  assert.equal(
    sourceVideoUrl(data.video),
    "https://www.youtube.com/watch?v=abcdefghijk",
  );
  const long = "原文🧭".repeat(500);
  const pages = posterPages(long);
  assert.ok(pages.length > 1);
  assert.equal(pages.join(""), long);
});
