const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(file, overrides = {}, globals = {}) {
  const filename = path.resolve(__dirname, "../", file);
  const module = { exports: {} };
  const requireModule = (name) => {
    if (name in overrides) return overrides[name];
    if (name === "server-only") return {};
    if (name === "react") return { cache: (fn) => fn };
    if (name.startsWith("@/")) return load(name.slice(2) + ".ts", overrides, globals);
    if (name.startsWith("."))
      return load(
        path.relative(path.resolve(__dirname, "../"), path.resolve(path.dirname(filename), name)) +
          ".ts",
        overrides,
        globals,
      );
    throw new Error("Unexpected module " + name);
  };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText,
    {
      module,
      exports: module.exports,
      require: requireModule,
      URL,
      URLSearchParams,
      Date,
      AbortSignal,
      process: { env: { NEXT_PUBLIC_BACKEND_API_URL: "https://backend.example/" } },
      ...globals,
    },
  );
  return module.exports;
}
const routes = load("lib/publicRoutes.ts");
const id = "11111111-1111-4111-8111-111111111111";
const published = {
  id,
  ticker: "NVDA",
  is_published: true,
  status: "completed",
  published_at: "2026-10-18T12:00:00Z",
};
const response = (data, status = 200) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => data,
});

test("public route inputs reject path/query injection and normalize page boundaries", () => {
  for (const ticker of ["../private", "NVDA?x=y", "", "nvda", "A/B", "X".repeat(21)])
    assert.equal(routes.validTicker(ticker), false);
  for (const ticker of ["NVDA", "BRK.B", "^GSPC", "BTC-USD", "0700.HK"])
    assert.equal(routes.validTicker(ticker), true);
  for (const value of ["0", "-1", "1.2", "abc", ["2"], "1000000"])
    assert.equal(routes.publicPage(value), null);
  assert.equal(routes.publicPage(undefined), 1);
  assert.equal(routes.publicPage("2"), 2);
  assert.equal(routes.publicPagePath("/research", 1), "/research");
  assert.equal(routes.publicPagePath("/research", 2), "/research/page/2");
  for (const value of ["/research", "/creators", "/stocks", "/stocks/NVDA"])
    assert.equal(routes.PAGINATED_PUBLIC_PATH.test(value), true);
  for (const value of [
    "/research/" + "1".repeat(8) + "/x",
    "/stocks/NVDA/page/2",
    "/share/creators/abc",
    "/dashboard",
  ])
    assert.equal(routes.PAGINATED_PUBLIC_PATH.test(value), false);
  assert.equal(routes.validReportId("../private"), false);
});

test("English reading routes cover research and creator lists but not untranslated pages", () => {
  for (const value of [
    "/stocks",
    "/stocks/NVDA/page/2",
    "/daily/2026-12-15",
    "/valuation",
    "/research",
    "/research/page/3",
    "/research/" + id,
    "/creators",
    "/creators/page/2",
  ])
    assert.equal(routes.ENGLISH_READING_PATH.test(value), true, value);
  for (const value of [
    "/research/performance",
    "/research/" + id + "/x",
    "/creators/rankings",
    "/share/creators/abc",
    "/congress",
    "/social",
    "/en/research",
  ])
    assert.equal(routes.ENGLISH_READING_PATH.test(value), false, value);
});

test("only published completed reports are visible and every read is anonymous and cache-tagged", async () => {
  let record = published;
  const calls = [];
  const api = load(
    "lib/publicContent.ts",
    {},
    {
      fetch: async (...args) => {
        calls.push(args);
        return response(record);
      },
    },
  );
  assert.equal(await api.getPublicResearch("../private"), null);
  assert.equal(calls.length, 0);
  assert.equal((await api.getPublicResearch(id)).ticker, "NVDA");
  record = { ...published, is_published: false };
  assert.equal(await api.getPublicResearch(id), null);
  record = { ...published, status: "running" };
  assert.equal(await api.getPublicResearch(id), null);
  for (const [url, options] of calls) {
    assert.equal(url, `https://backend.example/api/v1/trading-analysis/public/${id}`);
    assert.equal(options.cache, undefined);
    assert.equal(options.next.revalidate, api.PUBLIC_CONTENT_REVALIDATE_SECONDS);
    assert.deepEqual([...options.next.tags], [api.PUBLIC_CONTENT_TAG]);
    assert.equal(options.credentials, "omit");
    assert.equal(options.headers, undefined);
    assert.ok(options.signal instanceof AbortSignal);
  }
});

test("public reads wait longer during a build than at runtime", async () => {
  const timeoutFor = async (env) => {
    let timeout;
    const api = load(
      "lib/publicContent.ts",
      {},
      {
        process: { env },
        AbortSignal: { timeout: (ms) => (timeout = ms) },
        fetch: async () => response(published),
      },
    );
    await api.getPublicResearch(id);
    return timeout;
  };
  assert.equal(await timeoutFor({}), 15_000);
  const build = await timeoutFor({ NEXT_PHASE: "phase-production-build" });
  // Next abandons a page after 60s, so a longer wait would never be used.
  assert.ok(build >= 30_000 && build < 60_000, `build timeout was ${build}ms`);
});

test("missing content and upstream failure remain distinct", async () => {
  const missing = load("lib/publicContent.ts", {}, { fetch: async () => response(null, 404) });
  assert.equal(await missing.getPublicResearch(id), null);
  const failure = load("lib/publicContent.ts", {}, { fetch: async () => response({}, 503) });
  await assert.rejects(failure.getPublicResearch(id), /temporarily unavailable/);
  await assert.rejects(failure.getPublicOpinions(), /temporarily unavailable/);
  const networkFailure = load(
    "lib/publicContent.ts",
    {},
    {
      fetch: async () => {
        throw new Error("offline");
      },
    },
  );
  await assert.rejects(networkFailure.getPublicResearch(id), /offline/);
});

test("research listing excludes unpublished or unfinished entries and preserves API pagination", async () => {
  let url;
  const api = load(
    "lib/publicContent.ts",
    {},
    {
      fetch: async (value) => {
        url = new URL(value);
        return response({
          items: [
            published,
            { ...published, is_published: false },
            { ...published, status: "failed" },
          ],
          total: 50,
          offset: 20,
          limit: 20,
        });
      },
    },
  );
  const data = await api.getPublicResearchList(20, 20, "NVDA");
  assert.equal(data.items.length, 1);
  assert.equal(data.total, 50);
  assert.equal(url.pathname, "/api/v1/trading-analysis/public/list");
  assert.equal(url.searchParams.get("offset"), "20");
  assert.equal(url.searchParams.get("ticker"), "NVDA");
});

test("sitemap walks every report batch, adds opinion routes and pagination without account URLs", async () => {
  const reports = Array.from({ length: 205 }, (_, i) => ({
    ...published,
    id: `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`,
  }));
  const offsets = [];
  const api = {
    getPublicOpinions: async () => ({
      daily: [{ date: "2026-12-15", total: 4 }],
      creators: [{ channel_id: "creator1", total_opinions: 45 }],
      stocks: [{ ticker: "NVDA", total_opinions: 45 }],
    }),
    getPublicXhsDays: async () => [{ date_pt: "2026-11-21", captured_at: "2026-11-22T05:51:29Z" }],
    getPublicResearchList: async (offset, limit) => {
      offsets.push(offset);
      return { items: reports.slice(offset, offset + limit), total: reports.length };
    },
  };
  const sitemap = await load("lib/publicSitemap.ts", {
    "@/lib/publicContent": api,
  }).buildPublicSitemap();
  const urls = sitemap.map((entry) => entry.url);
  assert.deepEqual(offsets, [0, 100, 200]);
  assert.equal(urls.filter((url) => /app\/research\/[0-9]/.test(url)).length, 205);
  assert.equal(urls.filter((url) => /app\/en\/research\/[0-9]/.test(url)).length, 205);
  assert.ok(urls.includes("https://kolvex.app/research/page/11"));
  assert.ok(urls.includes("https://kolvex.app/research/performance"));
  assert.ok(urls.includes("https://kolvex.app/compare/NVDA-vs-AMD"));
  for (const route of ["/earnings", "/earnings/NVDA", "/creators/rankings"])
    assert.ok(urls.includes("https://kolvex.app" + route));
  assert.ok(urls.includes("https://kolvex.app/stocks/NVDA/page/3"));
  assert.ok(urls.includes("https://kolvex.app/social/trends"));
  assert.ok(urls.every((url) => !url.includes("?")));
  for (const path of [
    "/en/research",
    "/en/research/page/11",
    "/en/research/" + reports[0].id,
    "/en/creators",
    "/en/stocks/NVDA/page/3",
    "/en/daily/2026-12-15",
    "/daily/2026-12-15",
    "/valuation",
    "/en/valuation",
    "/congress",
    "/social",
    "/social/xiaohongshu",
    "/social/xiaohongshu/2026-11-21",
  ])
    assert.ok(urls.includes(`https://kolvex.app${path}`), path);
  assert.ok(urls.includes("https://kolvex.app/share/creators/creator1"));
  for (const path of [
    "/en/research/performance",
    "/en/creators/rankings",
    "/en/share/creators/creator1",
  ])
    assert.ok(!urls.includes("https://kolvex.app" + path), path);
  assert.equal(urls.filter((url) => url === "https://kolvex.app/stocks/NVDA").length, 1);
  assert.ok(urls.every((url) => !/dashboard|auth|api\//.test(url)));
  assert.ok(
    sitemap.some(
      (entry) => entry.lastModified?.toISOString() === published.published_at.replace("Z", ".000Z"),
    ),
  );
  api.getPublicOpinions = async () => {
    throw new Error("offline");
  };
  await assert.rejects(
    load("lib/publicSitemap.ts", { "@/lib/publicContent": api }).buildPublicSitemap(),
    /offline/,
  );
});

test("stock summary states only recorded counts and omits itself when nothing is recorded", () => {
  const seo = load("lib/publicSeo.ts");
  const counts = {
    total_opinions: 172,
    total_creators: 13,
    bullish_count: 64,
    bearish_count: 33,
    neutral_count: 75,
  };
  const latest = {
    ticker: "NVDA",
    channel_title: "博主A",
    opinion_date: "2026-11-13",
    sentiment: "bearish",
  };
  assert.equal(
    seo.stockOpinionSummary("NVDA", counts, latest, 2),
    "Kolvex 共收录 13 位博主对 NVDA 的 172 条观点：看多 64 条、看空 33 条、中性 75 条。最近一条来自「博主A」（2026-11-13，看空）。另有 2 篇已发布的 NVDA AI 研究报告。",
  );
  assert.equal(seo.stockOpinionSummary("NVDA", counts, null, 0).includes("最近一条"), false);
  assert.equal(seo.stockOpinionSummary("NVDA", { ...counts, total_opinions: 0 }, latest, 0), null);
  assert.equal(
    seo.stockOpinionSummary("NVDA", null, null, 3),
    "另有 3 篇已发布的 NVDA AI 研究报告。",
  );
});

test("English stock summary keeps source names and formats the recorded New York date", () => {
  const seo = load("lib/publicSeo.ts");
  const counts = {
    total_opinions: 1,
    total_creators: 1,
    bullish_count: 0,
    bearish_count: 1,
    neutral_count: 0,
  };
  const latest = {
    ticker: "NVDA",
    channel_title: "原始博主名称",
    opinion_date: "2026-11-17T00:30:00Z",
    sentiment: "bearish",
  };
  assert.equal(
    seo.stockOpinionSummary("NVDA", counts, latest, 1, "en"),
    "Kolvex has recorded 1 opinion on NVDA from 1 creator: 0 bullish, 1 bearish, and 0 neutral. The latest opinion comes from 原始博主名称 (Nov 16, 2026, bearish). Published AI research on NVDA: 1 report.",
  );
  assert.equal(seo.stockOpinionSummary("NVDA", null, null, 0, "en"), null);
});

test("opinion structured data mirrors each recorded opinion and its source video", () => {
  const seo = load("lib/publicSeo.ts");
  const data = seo.opinionCollectionData(
    "NVDA 股票研究与博主观点",
    "/stocks/NVDA/page/2",
    [
      {
        ticker: "NVDA",
        company_name: "NVIDIA",
        sentiment: "bullish",
        channel_title: "博主A",
        opinion_date: "2026-11-13",
        video_url: "https://www.youtube.com/watch?v=abc",
        summary: "看好数据中心",
      },
      { ticker: "NVDA", sentiment: null },
    ],
    { "@type": "Corporation", tickerSymbol: "NVDA" },
  );
  assert.equal(data["@type"], "CollectionPage");
  assert.equal(data.url, "https://kolvex.app/stocks/NVDA/page/2");
  assert.equal(data.mainEntity.numberOfItems, 2);
  const [first, second] = data.mainEntity.itemListElement.map((entry) => entry.item);
  assert.equal(first.author.name, "博主A");
  assert.equal(first.dateCreated, "2026-11-13");
  assert.equal(first.url, "https://www.youtube.com/watch?v=abc");
  assert.equal(first.text, "看好数据中心");
  assert.equal(first.keywords, "看多");
  assert.equal(first.about.name, "NVIDIA");
  // Missing fields are omitted, never filled with placeholders.
  assert.equal(second.author, undefined);
  assert.equal(second.text, undefined);
  assert.equal(second.url, undefined);
});

test("public trends separate weekly volume from creator votes and exclude small samples", () => {
  const { publicTrends, stockLabel } = load("lib/publicTrends.ts");
  assert.equal(stockLabel("NVDA", " NVIDIA "), "NVIDIA (NVDA)");
  assert.equal(stockLabel("NVDA", "nvda"), "NVDA");
  const stock = (ticker, bullish, bearish, neutral, recent) => ({
    ticker,
    total_opinions: 100,
    discussion_heat: { recent, previous: 2 },
    creator_distribution: { bullish, bearish, neutral, total: bullish + bearish + neutral },
  });
  const result = publicTrends([
    stock("A", 3, 0, 1, 1),
    stock("B", 1, 4, 0, 3),
    stock("C", 2, 2, 0, 0),
    stock("D", 2, 0, 0, 6),
    stock("../E", 5, 0, 0, 20),
    { ticker: "F", total_opinions: 5 },
  ]);
  assert.equal(result.heat.map((s) => s.ticker).join(), "D,B,A");
  assert.equal(result.consensus.map((s) => s.ticker).join(), "B,A");
  assert.equal(result.split.map((s) => s.ticker).join(), "C,B");
});

test("public stock aliases and reciprocal language metadata retain the page number", () => {
  const { chineseName } = load("lib/publicDiscovery.ts");
  assert.equal(chineseName("NVDA", "NVIDIA"), "英伟达");
  assert.equal(chineseName("UNKNOWN", "source"), "source");
  const { localizedMetadata } = load("lib/publicSeo.ts");
  for (const prefix of ["", "/en"]) {
    const m = localizedMetadata(
      prefix + "/research/" + id,
      ["中文", "说明"],
      ["English", "Description"],
    );
    assert.equal(m.openGraph.locale, prefix ? "en_US" : "zh_CN");
    assert.equal(m.alternates.languages.en, "https://kolvex.app/en/research/" + id);
    assert.equal(m.alternates.languages["x-default"], "https://kolvex.app/research/" + id);
  }
  for (const prefix of ["", "/en"]) {
    const path = prefix + "/stocks/NVDA/page/2";
    const m = localizedMetadata(path, ["中文", "说明"], ["English", "Description"]);
    assert.equal(m.title, prefix ? "English" : "中文");
    assert.equal(m.alternates.canonical, "https://kolvex.app" + path);
    assert.equal(m.alternates.languages.en, "https://kolvex.app/en/stocks/NVDA/page/2");
    assert.equal(m.alternates.languages["zh-CN"], "https://kolvex.app/stocks/NVDA/page/2");
  }
});

test("daily archive uses only populated calendar days and equal date bounds", async () => {
  const { archiveDays } = load("lib/publicDiscovery.ts");
  assert.equal(
    archiveDays([
      { date: "2024-02-28", total: 1 },
      { date: "2024-02-29", total: 2 },
      { date: "2025-02-29", total: 1 },
      { date: "2025-03-01", total: 0 },
    ])
      .map((d) => d.date)
      .join(),
    "2024-02-29,2024-02-28",
  );
  const calls = [];
  const api = load(
    "lib/publicContent.ts",
    {},
    {
      fetch: async (url) => {
        calls.push(new URL(url));
        return response({ creators: [], stocks: [], latest: [] });
      },
    },
  );
  assert.equal(await api.getPublicOpinions("", 0, 10, "2025-02-29"), null);
  await api.getPublicOpinions("", 0, 10, "2024-02-29");
  assert.equal(calls.length, 1);
  for (const key of ["date_from", "date_to"])
    assert.equal(calls[0].searchParams.get(key), "2024-02-29");
});

test("manual PE and PEG support positive inputs without fabricated defaults", () => {
  const { perShare } = load("lib/publicDiscovery.ts");
  assert.equal(perShare("5", "20").value, 100);
  assert.equal(perShare("5", "1.5", "10").value, 75);
  for (const bad of ["", "0", "-1", "NaN", "Infinity"]) {
    assert.equal(perShare(bad, "1"), null);
    assert.equal(perShare("1", bad), null);
    assert.equal(perShare("1", "2", bad), null);
  }
  assert.equal(perShare("1e308", "10"), null);
});

test("public research filters on Chinese names, ticker and direction together", () => {
  const { excerpt, matchesReport } = load("lib/researchDiscovery.ts");
  const report = { ...published, final_decision: "SELL" };
  assert.equal(matchesReport(report, " 英伟达 ", "SELL"), true);
  assert.equal(matchesReport(report, "nvda", "BUY"), false);
  assert.equal(matchesReport(report, "nvda", ""), true);
  assert.equal(matchesReport({ ticker: "UNKNOWN" }, "英伟达", ""), false);
  assert.equal(excerpt("## Report\n**Evidence**   only"), "Evidence only");
});

test("growth tracker omits query strings, credentials, private pages and opted-out browsers", () => {
  const requests = [];
  const store = new Map();
  const storage = { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) };
  const location = { pathname: "/dashboard/portfolio", search: "?utm_source=x&token=test" };
  const navigator = {};
  const { recordGrowth } = load(
    "lib/growth.ts",
    {},
    {
      crypto: { randomUUID: () => id },
      localStorage: storage,
      sessionStorage: storage,
      fetch: async (_, req) => requests.push(req),
      location,
      navigator,
    },
  );
  recordGrowth("view");
  location.pathname = "/stocks/NVDA";
  recordGrowth("view");
  navigator.globalPrivacyControl = true;
  recordGrowth("view");
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(requests[0].body), {
    visitor: id,
    channel: "x",
    page: "/stocks/NVDA",
    event: "view",
  });
  assert.equal(requests[0].credentials, "omit");
  assert.equal(requests[0].referrerPolicy, "no-referrer");
});

test("earnings tickers and public charts exclude invalid symbols and break at missing sessions", () => {
  const { companyTicker, seriesPath } = load("lib/publicEquity.ts");
  assert.ok(companyTicker("BRK.B"));
  assert.ok(!companyTicker("A/B"));
  assert.ok(!companyTicker("NVDA?key=1"));
  assert.equal(seriesPath([{ value: null }]), "");
  const path = seriesPath([1, 2, null, 4, 4].map((value) => ({ value })));
  assert.equal(path.match(/M/g).length, 2);
  assert.ok(!path.includes("NaN"));
});

test("report excerpts prefer substantive source sentences and flag only new wording", () => {
  const { changeExcerpt } = load("lib/publicEquity.ts");
  const first = "Revenue grew 10% in this period.";
  const next = "Excellent! I now have a dataset.\nRevenue grew 15% in this period.";
  const diff = changeExcerpt(first, next, "fundamentals");
  assert.equal(diff.before, first);
  assert.equal(diff.after, "Revenue grew 15% in this period.");
  assert.equal(diff.changed, true);
  assert.equal(changeExcerpt(next, next).changed, false);
  assert.equal(changeExcerpt(undefined, next).changed, false);
  assert.equal(
    changeExcerpt(
      "## Recommendation: **Sell**\nA different recommendation from another analyst would change this outcome.",
      "The position is unchanged.",
    ).before,
    "Recommendation: Sell",
  );
});

test("delayed closes keep their own date, never the latest session's return", () => {
  const { latestClose } = load("lib/publicEquity.ts");
  const data = {
    as_of: "2026-12-17",
    price: null,
    daily: 5,
    series: [
      { day: "2026-12-15", value: 90 },
      { day: "2026-12-16", value: 100 },
      { day: "2026-12-17", value: null },
    ],
  };
  const delayed = latestClose(data);
  assert.equal(delayed.day, "2026-12-16");
  assert.equal(delayed.value, 100);
  assert.equal(delayed.daily, null);
  assert.equal(latestClose({ ...data, series: [] }), null);
  assert.equal(latestClose({ ...data, series: [{ day: "2026-12-17", value: null }] }), null);
  const fresh = latestClose({ ...data, price: 105 });
  assert.equal(fresh.daily, 5);
  assert.equal(fresh.day, data.as_of);
});

test("price chart ranges preserve missing sessions and cursor geometry", () => {
  const { chartPoints, sessionWindow } = load("lib/publicEquity.ts");
  const rows = Array.from({ length: 63 }, (_, i) => ({
    day: String(i),
    value: i === 60 ? null : i + 1,
  }));
  for (const n of [5, 21, 63]) {
    const points = sessionWindow(rows, n);
    assert.equal(points.length, n);
    assert.equal(points.at(-1).value, 63);
    assert.equal(points.at(-3).value, null);
  }
  const coords = chartPoints(rows.slice(-5));
  assert.equal(coords[0].x, 0);
  assert.equal(coords[2], null);
  assert.equal(coords[4].x, 400);
  assert.equal(coords[4].y, 4);
  assert.equal(chartPoints([{ value: 8 }])[0].x, 200);
});
