const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const source = ts.transpileModule(
  fs.readFileSync(require("node:path").join(__dirname, "../lib/youtubeOpinionsApi.ts"), "utf8"),
  {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  },
).outputText;
function fixture(fetch, storage = new Map(), browser = true) {
  const exports = {};
  const cache = require("./helpers/client-cache.cjs")();
  let now = 0;
  const window = browser
    ? {
        sessionStorage: {
          getItem: (key) => storage.get(key) ?? null,
          setItem: (key, value) => storage.set(key, value),
          removeItem: (key) => storage.delete(key),
        },
      }
    : undefined;
  vm.runInNewContext(source, {
    window,
    exports,
    require: () => cache,
    fetch,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    Date: { now: () => now },
  });
  return {
    api: exports,
    advance: (ms) => {
      now += ms;
    },
  };
}
const response = (data) => ({ ok: true, json: async () => data });

test("context and detail share one fetch, including offset zero, and reuse resolved data", async () => {
  let resolve;
  let calls = 0;
  const { api } = fixture(() => {
    calls++;
    return new Promise((done) => {
      resolve = done;
    });
  });
  const params = { channel_id: "creator1", limit: 40 };
  const first = api.getYouTubeOpinionDashboard(params);
  const second = api.getYouTubeOpinionDashboard({ ...params, offset: 0 });
  assert.equal(first, second);
  const data = { latest: [{ id: "opinion1" }] };
  resolve(response(data));
  assert.equal(await first, data);
  assert.equal(api.getCachedYouTubeOpinionDashboard(params), data);
  await api.getYouTubeOpinionDashboard(params);
  assert.equal(calls, 1);
});

test("creators, dates, sentiments and pagination do not reuse each other", async () => {
  let calls = 0;
  const { api } = fixture(async (url) => {
    calls++;
    return response({ url });
  });
  for (const params of [
    { channel_id: "a" },
    { channel_id: "b" },
    { channel_id: "a", date_from: "2026-10-01" },
    { channel_id: "a", sentiment: "bullish" },
    { channel_id: "a", offset: 40 },
  ]) {
    await api.getYouTubeOpinionDashboard(params);
  }
  assert.equal(calls, 5);
});

test("expired responses and failed requests are fetched again", async () => {
  let calls = 0;
  const { api, advance } = fixture(async () => {
    calls++;
    if (calls === 1) throw new Error("offline");
    return response({ version: calls });
  });
  await assert.rejects(api.getYouTubeOpinionDashboard(), /offline/);
  await api.getYouTubeOpinionDashboard();
  advance(60_001);
  assert.equal(
    api.getCachedYouTubeOpinionDashboard().version,
    2,
    "stale data remains readable while revalidating",
  );
  await api.getYouTubeOpinionDashboard();
  assert.equal(calls, 3);
});

test("manual refresh and successful edits invalidate cached results", async () => {
  let calls = 0;
  const { api } = fixture(async () => response({ version: ++calls }));
  await api.getYouTubeOpinionDashboard();
  api.clearYouTubeDashboardCache();
  await api.getYouTubeOpinionDashboard();
  await api.updateYouTubeCreator("creator1", { channel_title: "Updated" });
  assert.equal(api.getCachedYouTubeOpinionDashboard(), undefined);
  await api.getYouTubeOpinionDashboard();
  assert.equal(calls, 4);
});

test("deleting a creator targets only that channel and drops cached results", async () => {
  const calls = [];
  const { api } = fixture(async (url, options) => {
    calls.push([url, options.method]);
    return response({ videos: 1, opinions: 2 });
  });
  await api.getYouTubeOpinionDashboard();
  await api.deleteYouTubeCreator("UC a/b");
  assert.deepEqual(calls.at(-1), ["/api/youtube-opinions/creators/UC%20a%2Fb", "DELETE"]);
  assert.equal(api.getCachedYouTubeOpinionDashboard(), undefined);
});

test("late responses cannot restore an invalidated or replaced cache entry", async () => {
  const pending = [];
  const { api } = fixture(() => new Promise((resolve) => pending.push(resolve)));
  const old = api.getYouTubeOpinionDashboard();
  api.clearYouTubeDashboardCache();
  const current = api.getYouTubeOpinionDashboard();
  pending[1](response({ version: 2 }));
  await current;
  pending[0](response({ version: 1 }));
  await old;
  assert.equal(api.getCachedYouTubeOpinionDashboard().version, 2);
});

test("video feed forwards video pagination and preserves complete groups", async () => {
  const data = {
    videos: [
      { videoId: "one", opinions: Array.from({ length: 45 }, (_, i) => ({ id: String(i) })) },
    ],
    pagination: { total: 1, has_more: false },
  };
  let requested;
  const { api } = fixture(async (url) => {
    requested = url;
    return response(data);
  });
  const result = await api.getYouTubeVideoFeed(20, 40);
  assert.equal(requested, "/api/youtube-opinions/videos?limit=20&offset=40");
  assert.equal(result.videos[0].opinions.length, 45);
});

test("video feed aborts with its consumer and failures remain retryable", async () => {
  let attempt = 0;
  const { api } = fixture((url, options) => {
    attempt++;
    if (attempt > 1) return Promise.resolve(response({ videos: [] }));
    return new Promise((resolve, reject) =>
      options.signal.addEventListener("abort", () => reject(new Error("aborted"))),
    );
  });
  const controller = new AbortController();
  const request = api.getYouTubeVideoFeed(20, 0, controller.signal);
  controller.abort();
  await assert.rejects(request, /aborted/);
  await api.getYouTubeVideoFeed();
  assert.equal(attempt, 2);
});

test("reload restores fresh snapshots without a request and revalidates stale snapshots", async () => {
  const storage = new Map();
  let calls = 0;
  const fetch = async () => response({ version: ++calls });
  await fixture(fetch, storage).api.getYouTubeOpinionDashboard();
  const reload = fixture(fetch, storage);
  assert.equal(reload.api.getCachedYouTubeOpinionDashboard().version, 1);
  await reload.api.getYouTubeOpinionDashboard();
  assert.equal(calls, 1);
  reload.advance(60_001);
  assert.equal(reload.api.getCachedYouTubeOpinionDashboard().version, 1);
  await reload.api.getYouTubeOpinionDashboard();
  assert.equal(calls, 2);
  reload.api.clearYouTubeDashboardCache();
  assert.equal(storage.size, 0);
});

test("failed refresh retains a snapshot and allows retries; forbidden clears it", async () => {
  let calls = 0,
    status;
  const { api, advance } = fixture(async () => {
    if (++calls > 1) throw Object.assign(Error("failed"), { status });
    return response({ version: 1 });
  });
  await api.getYouTubeOpinionDashboard();
  advance(60_001);
  await assert.rejects(api.getYouTubeOpinionDashboard());
  assert.equal(api.getCachedYouTubeOpinionDashboard().version, 1);
  await assert.rejects(api.getYouTubeOpinionDashboard());
  assert.equal(calls, 3);
  status = 403;
  await assert.rejects(api.getYouTubeOpinionDashboard());
  assert.equal(api.getCachedYouTubeOpinionDashboard(), undefined);
});

test("snapshots expire after fifteen minutes and blocked storage uses memory", async () => {
  const saved = fixture(async () => response({ version: 1 }));
  await saved.api.getYouTubeOpinionDashboard();
  saved.advance(15 * 60_000 + 1);
  assert.equal(saved.api.getCachedYouTubeOpinionDashboard(), undefined);
  let calls = 0;
  const blocked = fixture(async () => response({ version: ++calls }), {
    get() {
      throw Error("blocked");
    },
    set() {
      throw Error("quota");
    },
    delete() {
      throw Error("blocked");
    },
  });
  await blocked.api.getYouTubeOpinionDashboard();
  await blocked.api.getYouTubeOpinionDashboard();
  assert.equal(calls, 1);
});

test("server reads never share dashboard responses", async () => {
  let calls = 0;
  const { api } = fixture(async () => response({ version: ++calls }), new Map(), false);
  await api.getYouTubeOpinionDashboard();
  await api.getYouTubeOpinionDashboard();
  assert.equal(calls, 2);
  assert.equal(api.getCachedYouTubeOpinionDashboard(), undefined);
});
