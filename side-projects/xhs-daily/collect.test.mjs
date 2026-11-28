import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  collectorOptions,
  collectViaDaemon,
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
});

// A fake daemon: answers each request with the next code; on 0 it writes raw.json like the real one.
async function fakeDaemon(codes) {
  const base = await mkdtemp(join(tmpdir(), "kxhs-"));
  const path = join(base, "s.sock");
  const requests = [];
  const server = createServer(socket => {
    socket.setEncoding("utf8");
    socket.once("data", async line => {
      const request = JSON.parse(line);
      requests.push(request);
      const code = codes.shift();
      if (code === 0) await writeFile(join(request.directory, "raw.json"), JSON.stringify({ status: "complete" }));
      socket.end(JSON.stringify({ code }) + "\n");
    });
  });
  await new Promise(done => server.listen(path, done));
  return { base, path, requests, close: () => new Promise(done => server.close(done)) };
}

test("waits while the daemon is busy with an X run, then collects", async () => {
  const daemon = await fakeDaemon([75, 75, 0]);
  try {
    const code = await collectViaDaemon(daemon.base, { deepReads: 1 }, { path: daemon.path, retryMs: 5, waitMs: 1000 });
    assert.equal(code, 0);
    assert.equal(daemon.requests.length, 3);
    assert.deepEqual(daemon.requests[0], { job: "xhs", directory: daemon.base, options: { deepReads: 1 } });
    assert.equal(JSON.parse(await readFile(join(daemon.base, "raw.json"), "utf8")).status, "complete");
  } finally {
    await daemon.close();
    await rm(daemon.base, { recursive: true, force: true });
  }
});

test("a missing daemon or a Chrome it cannot reach still leaves an honest raw.json", async () => {
  const base = await mkdtemp(join(tmpdir(), "kxhs-"));
  try {
    assert.equal(await collectViaDaemon(base, {}, { path: join(base, "none.sock") }), 2);
    const raw = JSON.parse(await readFile(join(base, "raw.json"), "utf8"));
    assert.deepEqual([raw.status, raw.reason, raw.posts], ["browser_unavailable", "daemon_not_running", []]);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
  const daemon = await fakeDaemon([2]);
  try {
    assert.equal(await collectViaDaemon(daemon.base, {}, { path: daemon.path }), 2);
    const raw = JSON.parse(await readFile(join(daemon.base, "raw.json"), "utf8"));
    assert.equal(raw.reason, "browser_unavailable");
  } finally {
    await daemon.close();
    await rm(daemon.base, { recursive: true, force: true });
  }
});
