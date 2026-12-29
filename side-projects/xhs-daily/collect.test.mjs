import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  collectorOptions,
  collectWithAside,
  DEFAULTS,
  isRecent,
  parseCommentTotal,
  parseCount,
  parseNoteHref,
  pickDeepReads,
} from "./collect.mjs";

const ID = "6740a1b2c3d4e5f6a7b8c9d0";

test("note links become canonical /explore/ URLs and keep xsec_token", () => {
  assert.deepEqual(parseNoteHref(`/search_result/${ID}?xsec_token=AB%3D&xsec_source=`), {
    note_id: ID,
    url: `https://www.xiaohongshu.com/explore/${ID}?xsec_token=AB%3D&xsec_source=pc_search`,
    has_token: true,
  });
  assert.deepEqual(parseNoteHref(`/explore/${ID}`), {
    note_id: ID,
    url: `https://www.xiaohongshu.com/explore/${ID}`,
    has_token: false,
  });
  assert.equal(parseNoteHref(`https://evil.example/explore/${ID}`), null);
  assert.equal(parseNoteHref("/user/profile/5f00aa"), null);
  assert.equal(parseNoteHref(null), null);
});

test("counts parse 万 and never invent zero", () => {
  assert.equal(parseCount("1.2万"), 12000);
  assert.equal(parseCount("856"), 856);
  assert.equal(parseCount("赞"), null);
  assert.equal(parseCount(""), null);
  assert.equal(parseCommentTotal("共 1,234 条评论"), 1234);
  assert.equal(parseCommentTotal("评论"), null);
});

test("deep reads prefer recent openable posts, then likes", () => {
  const posts = [
    { note_id: "a", has_token: true, published_raw: "3天前", likes: 900 },
    { note_id: "b", has_token: true, published_raw: "5小时前", likes: 10 },
    { note_id: "c", has_token: false, published_raw: "1小时前", likes: 999 },
    { note_id: "d", has_token: true, published_raw: "20分钟前", likes: 50 },
  ];
  assert.deepEqual(pickDeepReads(posts, 3).map(post => post.note_id), ["d", "b", "a"]);
  assert.equal(isRecent("刚刚"), true);
  assert.equal(isRecent("昨天 23:50"), false);
});

test("options keep only known, bounded values", () => {
  assert.deepEqual(collectorOptions(null), DEFAULTS);
  const options = collectorOptions({ keywords: ["  英伟达 ", "", 3], deepReads: 2, scrollsPerKeyword: 99, evil: true });
  assert.deepEqual(options.keywords, ["英伟达"]);
  assert.equal(options.deepReads, 2);
  assert.equal(options.scrollsPerKeyword, DEFAULTS.scrollsPerKeyword);
  assert.equal("evil" in options, false);
  assert.deepEqual(options.stockKeywords, DEFAULTS.stockKeywords);
  assert.deepEqual(collectorOptions({ stockKeywords: [] }).stockKeywords, []);
});

test("an unreachable Aside still leaves an honest raw.json", async () => {
  const base = await mkdtemp(join(tmpdir(), "kxhs-"));
  try {
    const openSession = async () => { throw Object.assign(new Error("not running"), { name: "AsideUnavailable" }); };
    assert.equal(await collectWithAside(base, {}, { openSession }), 2);
    const raw = JSON.parse(await readFile(join(base, "raw.json"), "utf8"));
    assert.deepEqual([raw.status, raw.reason, raw.posts], ["browser_unavailable", "aside_unavailable", []]);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("a signed-out session stops the day as login_required and closes the session", async () => {
  const base = await mkdtemp(join(tmpdir(), "kxhs-"));
  let closed = false;
  const page = {
    setDefaultTimeout() {},
    setDefaultNavigationTimeout() {},
    url: () => "https://www.xiaohongshu.com/explore",
    goto: async () => null,
    locator: () => ({
      first: () => ({
        waitFor: async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); },
        isVisible: async () => false,
      }),
      innerText: async () => "",
    }),
  };
  const openSession = async () => ({ newPage: async () => page, close: async () => { closed = true; } });
  try {
    assert.equal(await collectWithAside(base, {}, { openSession }), 1);
    const raw = JSON.parse(await readFile(join(base, "raw.json"), "utf8"));
    assert.deepEqual([raw.status, raw.reason], ["login_required", "not_signed_in"]);
    assert.equal(closed, true);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("a captcha in the single-stock step keeps the finished daily run", async () => {
  const base = await mkdtemp(join(tmpdir(), "kxhs-"));
  let url = "";
  const card = { hrefs: [`/explore/${ID}?xsec_token=T`], title: "美股", author: "a", time: "1小时前", likes: "3" };
  const locator = {
    first: () => locator, filter: () => locator,
    waitFor: async () => {}, isVisible: async () => false, innerText: async () => "",
    evaluateAll: async () => [card], evaluate: async () => {},
    hover: async () => {}, click: async () => {}, count: async () => 1,
  };
  const page = {
    setDefaultTimeout() {}, setDefaultNavigationTimeout() {},
    goto: async target => {
      url = target.includes(encodeURIComponent("看空")) ? "https://www.xiaohongshu.com/website-login/captcha" : target;
    },
    url: () => url,
    locator: () => locator,
    mouse: { move: async () => {}, wheel: async () => {} },
    evaluate: async () => ({ body: "正文", time: null, total: null, comments: [] }),
  };
  const realTimeout = globalThis.setTimeout;
  globalThis.setTimeout = callback => setImmediate(callback);
  try {
    const openSession = async () => ({ newPage: async () => page, close: async () => {} });
    const options = { keywords: ["美股"], stockKeywords: ["看多", "看空", "加仓"] };
    assert.equal(await collectWithAside(base, options, { openSession }), 0);
    const raw = JSON.parse(await readFile(join(base, "raw.json"), "utf8"));
    assert.equal(raw.status, "complete");
    assert.deepEqual(raw.warnings, ["stock_step_stopped:captcha"]);
    assert.deepEqual(raw.posts[0].keywords, ["美股"]);
    assert.deepEqual(raw.stock_posts[0].keywords, ["看多"]);
    assert.equal(raw.deep_reads.length, 1);
  } finally {
    globalThis.setTimeout = realTimeout;
    await rm(base, { recursive: true, force: true });
  }
});
