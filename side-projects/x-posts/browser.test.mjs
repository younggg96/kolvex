import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, copyFile, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
// Headless Chrome only serves fixture pages to test the collector logic; production runs in Aside.
import { browserTab, collectRun, describeFailure, openCollectorSession, signedIn } from "./browser.mjs";
import { createXCollector } from "./collect-in-cua.mjs";

test("Playwright adapter preserves original text and safe checkpoint evidence", async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const root = await mkdtemp(join(tmpdir(), "kolvex-x-browser-"));
  try {
    const page = await browser.newPage();
    const url = "https://x.com/testuser";
    await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: `
      <button role="tab" aria-selected="true">Posts</button>
      <article data-testid="tweet">
        <a href="/testuser/status/11"><time datetime="2026-11-17T12:00:00Z">Today</time></a>
        <div data-testid="tweetText">Original $TSLA</div>
      </article>
      <article data-testid="tweet">
        <a href="/testuser/status/10"><time datetime="2026-11-16T12:00:00Z">Yesterday</time></a>
        <div data-testid="tweetText">Previous checkpoint</div>
      </article>` }));
    await mkdir(join(root, "data/incoming"), { recursive: true });
    await copyFile(new URL("./extract-posts.js", import.meta.url), join(root, "extract-posts.js"));
    await writeFile(join(root, "plan.json"), JSON.stringify({ sources: [
      { username: "testuser", url, stop_ids: ["10"], max_posts: 50, max_scrolls: 5 },
    ] }));
    const collector = await createXCollector(browserTab(page), root, root);
    const result = await collector.collect("testuser");
    assert.equal(result.complete, true);
    assert.equal(result.reason, "checkpoint");
    const exported = JSON.parse(await readFile(join(root, "testuser-export.json"), "utf8"));
    assert.equal(exported.posts[0].text, "Original $TSLA");
    assert.ok(exported.posts.some(post => post.id === "10"));
    await page.setContent('<h1>Rate limit exceeded</h1><button role="tab" aria-selected="true" hidden>Posts</button>');
    const state = await browserTab(page).getAXState();
    assert.match(state, /2 text Rate limit exceeded/);
    assert.doesNotMatch(state, /selected/);
  } finally {
    await browser.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("login failures explain the cause without leaking URLs", () => {
  const timeout = Object.assign(new Error("locator.waitFor: Timeout 900000ms exceeded."), { name: "TimeoutError" });
  assert.match(describeFailure(timeout, "login"), /15 分钟/);
  assert.match(describeFailure(new Error("Target page, context or browser has been closed")), /标签页被关闭/);
  assert.match(describeFailure(Object.assign(new Error("x"), { name: "AsideUnavailable" })), /aside\.json/);
  const other = describeFailure(new TypeError("bad https://x.com/i/flow?token=abc\nstack"));
  assert.match(other, /TypeError/);
  assert.doesNotMatch(other, /token|stack/);
});

test("signed-in detection accepts the narrow-window profile link", async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<a data-testid="AppTabBar_Profile_Link" href="/me">Profile</a>');
    assert.equal(await page.locator(signedIn).first().isVisible(), true);
    await page.setContent('<a href="/i/flow/login">Sign in</a>');
    assert.equal(await page.locator(signedIn).count(), 0);
  } finally {
    await browser.close();
  }
});

test("a signed-out Aside session marks every source login_required", async () => {
  const root = await mkdtemp(join(tmpdir(), "kolvex-x-login-"));
  try {
    await writeFile(join(root, "plan.json"), JSON.stringify({ sources: [{ username: "a" }, { username: "b" }] }));
    const closed = [];
    const session = {
      async newPage() {
        return {
          setDefaultTimeout() {},
          setDefaultNavigationTimeout() {},
          goto: async () => null,
          locator: () => ({ first: () => ({ waitFor: async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); } }) }),
          close: async () => { closed.push(true); },
        };
      },
    };
    assert.equal(await collectRun(session, root), 2);
    for (const handle of ["a", "b"]) {
      const summary = JSON.parse(await readFile(join(root, handle + "-summary.json"), "utf8"));
      assert.equal(summary.reason, "login_required");
    }
    assert.equal(closed.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

async function runCollector({ timeline, details = {}, synced = [], stops = ["10"] }) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const root = await mkdtemp(join(tmpdir(), "kolvex-x-gaps-"));
  try {
    const page = await browser.newPage();
    await page.route("**/*", route => {
      const id = route.request().url().match(/\/status\/(\d+)$/)?.[1];
      route.fulfill({ contentType: "text/html", body: id ? details[id] || "" : timeline });
    });
    await mkdir(join(root, "data/incoming"), { recursive: true });
    await mkdir(join(root, "state"), { recursive: true });
    if (synced.length) {
      await writeFile(join(root, "state/testuser.json"), JSON.stringify({ synced_post_ids: synced }));
    }
    await copyFile(new URL("./extract-posts.js", import.meta.url), join(root, "extract-posts.js"));
    await writeFile(join(root, "plan.json"), JSON.stringify({ sources: [
      { username: "testuser", url: "https://x.com/testuser", stop_ids: stops, max_posts: 60, max_scrolls: 2 },
    ] }));
    const collector = await createXCollector(browserTab(page), root, root);
    const summary = await collector.collect("testuser");
    const exported = await readFile(join(root, "testuser-export.json"), "utf8").then(JSON.parse, () => null);
    return { summary, exported };
  } finally {
    await browser.close();
    await rm(root, { recursive: true, force: true });
  }
}

const article = (id, inner) => `<article data-testid="tweet">
  <a href="/testuser/status/${id}"><time datetime="2026-11-${10 + Number(id) - 10}T12:00:00Z">t</time></a>${inner}</article>`;
const tabs = '<button role="tab" aria-selected="true">Posts</button>';
const checkpoint = article("10", '<div data-testid="tweetText">Previous checkpoint</div>');

test("subscriber-only posts are reported but no longer block the checkpoint", async () => {
  const { summary, exported } = await runCollector({ timeline: tabs
    + article("12", '<div data-testid="tweetText">New $NVDA</div>')
    + article("11", "<a>Subscribe to unlock</a>") + checkpoint });
  assert.equal(summary.complete, true);
  assert.equal(summary.reason, "checkpoint");
  assert.deepEqual(summary.missing, []);
  assert.deepEqual(summary.unavailable.map(item => item.id), ["11"]);
  assert.deepEqual(exported.posts.map(post => post.id).sort(), ["10", "12"]);
});

test("quote-only posts count as unavailable only after the detail page confirms it", async () => {
  const quoteOnly = article("11", '<div role="link"><div data-testid="tweetText">Someone else</div></div>');
  const confirmed = await runCollector({
    timeline: tabs + quoteOnly + checkpoint,
    details: { 11: tabs + quoteOnly },
  });
  assert.equal(confirmed.summary.complete, true);
  assert.deepEqual(confirmed.summary.unavailable.map(item => item.id), ["11"]);
  // Detail page never shows the post: still an unexplained gap, so the checkpoint stays.
  const unconfirmed = await runCollector({ timeline: tabs + quoteOnly + checkpoint, details: { 11: "<p>x</p>" } });
  assert.equal(unconfirmed.summary.complete, false);
  assert.deepEqual(unconfirmed.summary.missing.map(item => item.id), ["11"]);
});

test("a complete scan of already-imported posts still exports the new checkpoint", async () => {
  const { summary, exported } = await runCollector({
    timeline: tabs + article("11", '<div data-testid="tweetText">Old news</div>') + checkpoint,
    synced: ["11", "10"],
  });
  assert.equal(summary.complete, true);
  assert.equal(summary.new_posts, 0);
  assert.equal(exported.scan_complete, true);
  assert.deepEqual(exported.posts.map(post => post.id).sort(), ["10", "11"]);
});

test("a first scan exports full posts and skips subscriber-only ones instead of failing", async () => {
  const posts = Array.from({ length: 50 }, (_, index) => {
    const id = String(1000 - index);
    const inner = index === 3 ? "<a>Subscribe to unlock</a>" : `<div data-testid="tweetText">Post ${id}</div>`;
    return `<article data-testid="tweet"><a href="/testuser/status/${id}"><time datetime="2026-11-20T12:00:00Z">t</time></a>${inner}</article>`;
  });
  const { summary, exported } = await runCollector({ timeline: tabs + posts.join(""), stops: [] });
  assert.equal(summary.reason, "initial_window");
  assert.equal(summary.complete, true);
  assert.deepEqual(summary.unavailable.map(item => item.id), ["997"]);
  assert.equal(exported.posts.length, 49);
  assert.ok(!exported.posts.some(post => post.id === "997"));
});

test("disconnected Aside profile retries before collection without exposing account details", async () => {
  const events = [];
  const logs = [];
  let attempts = 0;
  const session = await openCollectorSession({
    open: async () => {
      events.push("open");
      if (++attempts === 1) throw Object.assign(new Error("Profile private@example.org is not connected to the daemon"), { name: "AsideUnavailable" });
      return "ready";
    },
    wake: async () => events.push("wake"),
    wait: async ms => events.push(ms),
    log: line => logs.push(line),
  });
  assert.equal(session, "ready");
  assert.deepEqual(events, process.platform === "darwin" ? ["open", "wake", 5000, "open"] : ["open", 5000, "open"]);
  assert.match(logs.join(" "), /断开/);
  assert.doesNotMatch(logs.join(" "), /private/);
});

test("Aside startup stops after one retry and skips retries for a missing CLI", async () => {
  for (const [message, expected] of [["timed out", 2], ["ENOENT", 1]]) {
    let attempts = 0;
    const error = Object.assign(new Error(message), { name: "AsideUnavailable" });
    await assert.rejects(openCollectorSession({
      open: async () => { attempts++; throw error; },
      wait: async () => {},
      log: () => {},
    }), error);
    assert.equal(attempts, expected);
  }
});
