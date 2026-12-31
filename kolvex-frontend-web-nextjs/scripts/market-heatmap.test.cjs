const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { BACKEND_CONFIG, backendConfig } = require("./helpers/backend-config.cjs");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

function load(file, mocks = {}, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(read(file), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      module,
      exports: module.exports,
      AbortSignal,
      ...globals,
      require: (name) => {
        if (name === BACKEND_CONFIG)
          return backendConfig({ NEXT_PUBLIC_BACKEND_API_URL: "https://backend.example" });
        if (!Object.hasOwn(mocks, name)) throw new Error(`Missing mock ${name}`);
        return mocks[name];
      },
    },
  );
  return module.exports;
}

const model = load("lib/marketHeatmap.ts", {
  "@/lib/format": load("lib/format.ts"),
  "./decision": { validTicker: (value) => /^[A-Z][A-Z0-9.-]{0,9}$/.test(value) },
  "./treemap": load("lib/treemap.ts"),
});

const myStocks = load("lib/myStocks.ts");
const { stockMarks, markedStocks } = myStocks;

const groups = load("lib/heatmapGroups.ts", {
  "./myStocks": myStocks,
  "./marketHeatmap": model,
  "./treemap": load("lib/treemap.ts"),
});

const stock = (symbol, cap, change = 1) => ({
  symbol,
  name: `${symbol} Inc`,
  price: 10,
  change_percent: change,
  market_cap: cap,
});
const industry = (key, stocks) => ({
  key,
  sector: "Technology",
  sector_zh: "科技",
  name: key,
  name_zh: "行业",
  stocks,
});
const payload = (patch) => ({
  source: "Yahoo Finance",
  period: "1d",
  session_date: "2026-12-17",
  start_date: null,
  fetched_at: "2026-12-17T21:00:00+00:00",
  stale: false,
  partial: false,
  industries: [
    industry("semiconductors", [stock("NVDA", 4e12, 11.75), stock("AMD", 4e11, -2)]),
    industry("banks-diversified", [stock("JPM", 8e11, null)]),
  ],
  ...patch,
});

test("contract accepts missing moves and rejects malformed quotes", () => {
  assert.equal(model.isMarketHeatmap(payload(), "1d"), true);
  const month = payload({ period: "1m", start_date: "2026-11-17" });
  assert.equal(model.isMarketHeatmap(month, "1m"), true);
  for (const bad of [
    null,
    payload({ source: "demo" }),
    payload({ session_date: "today" }),
    month, // another period's moves
    payload({ period: undefined }), // a backend that ignores `period`
    payload({ start_date: "2026-11-17" }),
    payload({ stale: undefined }),
    payload({ industries: [] }),
    payload({ industries: [industry("empty", [])] }),
    payload({ industries: [industry("x", [stock("../SPY", 1e12)])] }),
    payload({ industries: [industry("x", [stock("SPY", 0)])] }),
    payload({ industries: [industry("x", [stock("SPY", 1e12, "1")])] }),
  ])
    assert.equal(model.isMarketHeatmap(bad, "1d"), false);
  assert.equal(model.isMarketHeatmap(payload({ period: "1m", start_date: null }), "1m"), false);
});

test("an unknown period in the address bar is the one-day map", () => {
  assert.equal(model.heatmapPeriod("ytd"), "ytd");
  for (const value of [null, "", "5y", "1D", "__proto__"])
    assert.equal(model.heatmapPeriod(value), "1d");
});

test("industries never pass as themes, and a backend without `group` still serves industries", () => {
  assert.equal(groups.heatmapGroup("theme"), "theme");
  for (const value of [null, "", "sector", "__proto__"])
    assert.equal(groups.heatmapGroup(value), "industry");
  const themes = payload({ group: "theme" });
  assert.equal(groups.isHeatmapOf(themes, "theme", "1d"), true);
  assert.equal(groups.isHeatmapOf(themes, "industry", "1d"), false);
  assert.equal(groups.isHeatmapOf(payload(), "theme", "1d"), false);
  assert.equal(groups.isHeatmapOf(payload(), "industry", "1d"), true);
  assert.equal(groups.isHeatmapOf(payload({ group: "industry" }), "industry", "1d"), true);
  assert.equal(groups.isHeatmapOf(themes, "theme", "1m"), false);
});

test("a theme's move is the plain average of the stocks that have one", () => {
  assert.equal(groups.averageChange([stock("NVDA", 4e12, 3), stock("POET", 5e8, -1)]), 1);
  assert.equal(groups.averageChange([stock("NVDA", 4e12, 3), stock("CBRS", 3e10, null)]), 3);
  assert.equal(groups.averageChange([stock("CBRS", 3e10, null)]), null);
});

test("only themes have a ranking view", () => {
  assert.equal(groups.heatmapView("theme", "ranking"), "ranking");
  assert.equal(groups.heatmapView("theme", "list"), "theme");
  assert.equal(groups.heatmapView(null, "ranking"), "industry");
});

test("themes rank by average move, and one without quotes comes last", () => {
  const themes = [
    industry("none", [stock("CBRS", 3e10, null)]),
    industry("down", [stock("AMD", 4e11, -4), stock("INTC", 1e11, 1), stock("ARM", 1e11, null)]),
    industry("up", [stock("NVDA", 4e12, 3)]),
  ];
  const ranked = groups.rankThemes(themes);
  assert.deepEqual(
    Array.from(ranked, ({ theme, change, rising, quoted, best, worst }) => [
      theme.key,
      change,
      `${rising}/${quoted}`,
      best?.symbol ?? null,
      worst?.symbol ?? null,
    ]),
    [
      ["up", 3, "1/1", "NVDA", null],
      ["down", -1.5, "1/2", "INTC", "AMD"],
      ["none", null, "0/0", null, null],
    ],
  );
  assert.equal(themes[0].key, "none", "the map's own order is untouched");
});

test("a theme without a move has no rank, and every comparison is with a longer period", () => {
  const themes = [
    industry("none", [stock("CBRS", 3e10, null)]),
    industry("down", [stock("AMD", 4e11, -4)]),
    industry("up", [stock("NVDA", 4e12, 3)]),
  ];
  assert.deepEqual(
    Array.from(groups.themeRanks(groups.rankThemes(themes)), (entry) => entry.join(" ")),
    ["up 1", "down 2"],
  );
  const order = ["1d", "1w", "1m", "3m", "ytd", "1y"];
  for (const [period, longer] of Object.entries(groups.LONGER_PERIOD))
    if (longer) assert.ok(order.indexOf(longer) > order.indexOf(period), period);
  assert.deepEqual(Object.keys(groups.LONGER_PERIOD), order);
  assert.equal(groups.LONGER_PERIOD["1y"], null);
});

test("a stock lists its own themes with their rank among the ranked ones", () => {
  const themes = [
    industry("space", [stock("TSLA", 1e12, 1)]),
    industry("new", [stock("TSLA", 1e12, null)]),
    industry("autos", [stock("TSLA", 1e12, 1), stock("RIVN", 1e10, 5)]),
    industry("insurance", [stock("BRK-B", 1e12, 2)]),
  ];
  const found = (ticker) =>
    Array.from(groups.stockThemes(themes, ticker), ({ theme, change, rank, of }) =>
      [theme.key, change, rank, of].join(" "),
    );
  assert.deepEqual(found("TSLA"), ["autos 3 1 3", "space 1 3 3", "new   3"]);
  assert.deepEqual(found("BRK.B"), ["insurance 2 2 3"]);
  assert.deepEqual(found("KO"), []);
});

test("ranking bars share one zero line and stay inside the track", () => {
  const { zero, bars } = groups.changeBars([3, 0, null, -1]);
  assert.equal(zero, 25);
  assert.deepEqual(
    Array.from(bars, ({ left, width }) => [left, width]),
    [
      [25, 75],
      [25, 0],
      [25, 0],
      [0, 25],
    ],
  );
  assert.equal(groups.changeBars([2, 1]).zero, 0);
  assert.equal(groups.changeBars([-2, -1]).zero, 100);
  assert.equal(groups.changeBars([0, null]).bars[0].width, 0);
});

test("holdings outrank the Watchlist, and share classes match Yahoo's spelling", () => {
  const marks = stockMarks(["BRK.B", "MU"], ["mu", "NVDA"]);
  assert.deepEqual(
    Array.from(marks, (entry) => entry.join(" ")),
    ["MU held", "NVDA watched", "BRK-B held"],
  );
  const stocks = ["NVDA", "AMD", "MU", "NVDA", "BRK-B"].map((symbol) => ({ symbol }));
  const { held, watched } = markedStocks(stocks, marks);
  assert.deepEqual(Array.from(held), ["MU", "BRK-B"]);
  assert.deepEqual(Array.from(watched), ["NVDA"], "a stock in two themes counts once");
  assert.equal(markedStocks(stocks, stockMarks([], [])).held.length, 0);
});

test("small-cap themes stay readable beside giants, inside the map", () => {
  const themes = [
    industry("big-tech", [stock("AAPL", 4e12), stock("NVDA", 4e12)]),
    industry("quantum", [stock("IONQ", 1.6e10), stock("RGTI", 4e9)]),
  ];
  const area = ({ w, h }) => w * h;
  const [big, small] = groups.themeLayout(themes, 800, 500);
  const [plainBig, plainSmall] = model.heatmapLayout(themes, 800, 500);
  assert.ok(area(small) > 3 * area(plainSmall) && area(small) < area(big));
  assert.ok(area(plainBig) > area(big));
  for (const box of [big, small])
    for (const tile of box.tiles) {
      assert.ok(tile.x >= box.x && tile.x + tile.w <= box.x + box.w + 1e-6);
      assert.ok(tile.y >= box.y + box.header && tile.y + tile.h <= box.y + box.h + 1e-6);
    }
  assert.ok(big.x + big.w <= small.x || big.y + big.h <= small.y);
  // Tiles inside a theme still follow the square root of market cap.
  assert.ok(Math.abs(area(small.tiles[0]) / area(small.tiles[1]) - 2) < 0.15);
});

test("a name row drops the move before it hides the name", () => {
  assert.equal(groups.showsThemeChange("存储", 90), true);
  assert.equal(groups.showsThemeChange("半导体设备与材料", 110), false);
  assert.equal(groups.showsThemeChange("Rare earths, lithium & critical minerals", 160), true);
});

test("the scale widens with the days covered", () => {
  const full = (start_date, session_date = "2026-12-18") =>
    model.heatFullPercent({ start_date, session_date });
  assert.equal(full(null), 3);
  assert.equal(full("2026-12-11"), 9);
  assert.equal(full("2026-11-18"), 15);
  assert.equal(full("2026-09-18"), 30);
  assert.equal(full("2025-12-18"), 45);
  // YTD early in the year moves like a week or a month, not like a year.
  assert.equal(full("2025-12-31", "2026-01-09"), 9);
  assert.equal(full("2025-12-31", "2026-01-30"), 15);
});

test("tiles stay inside their industry, below its header, and never overlap", () => {
  const boxes = model.heatmapLayout(payload().industries, 800, 500);
  assert.deepEqual(
    Array.from(boxes, (box) => box.industry.key),
    ["semiconductors", "banks-diversified"],
  );
  const tiles = boxes.flatMap((box) => {
    assert.ok(box.header > 0);
    for (const tile of box.tiles) {
      assert.ok(tile.x >= box.x && tile.x + tile.w <= box.x + box.w + 1e-6);
      assert.ok(tile.y >= box.y + box.header && tile.y + tile.h <= box.y + box.h + 1e-6);
    }
    return Array.from(box.tiles);
  });
  assert.equal(tiles.length, 3);
  for (const a of tiles)
    for (const b of tiles)
      if (a !== b)
        assert.ok(
          a.x + a.w <= b.x + 1e-6 ||
            b.x + b.w <= a.x + 1e-6 ||
            a.y + a.h <= b.y + 1e-6 ||
            b.y + b.h <= a.y + 1e-6,
        );
  const area = (symbol) => {
    const tile = tiles.find((item) => item.stock.symbol === symbol);
    return tile.w * tile.h;
  };
  // Ten times the market cap is √10 times the area (minus hairline gaps).
  assert.ok(Math.abs(area("NVDA") / area("AMD") - Math.sqrt(10)) < 0.1);
});

test("labels are dropped rather than clipped", () => {
  const many = Array.from({ length: 300 }, (_, i) => stock(`T${i}`, 1e12 / (i + 1)));
  const [box] = model.heatmapLayout([industry("many", many)], 600, 400);
  let hidden = 0;
  for (const tile of box.tiles) {
    if (tile.symbolSize === null) {
      hidden += 1;
      assert.equal(tile.changeSize, null);
      continue;
    }
    assert.ok(tile.symbolSize >= 9);
    const lines = (tile.symbolSize + (tile.changeSize ?? 0)) * 1.2;
    assert.ok(lines <= tile.h, `${tile.stock.symbol} text is taller than its tile`);
  }
  assert.ok(hidden > 0 && hidden < many.length);
});

test("a tile with room shows its change, and wide tickers get smaller text", () => {
  const sizes = (symbol, side) =>
    model.heatmapLayout([industry("one", [stock(symbol, 1e12)])], side + 5, side + 25)[0].tiles[0];
  assert.ok(sizes("AVGO", 74).changeSize >= 10);
  assert.equal(sizes("AVGO", 40).changeSize, null);
  // "+1234.50%" needs more room than "+1.00%".
  const wide = (change) =>
    model.heatmapLayout([industry("one", [stock("AVGO", 1e12, change)])], 60, 80)[0].tiles[0];
  assert.ok(wide(1).changeSize > 0);
  assert.equal(wide(1234.5).changeSize, null);
  assert.ok(sizes("MMM", 40).symbolSize < sizes("TRV", 40).symbolSize);
});

test("colour is neutral without a move and deepens up to the full move", () => {
  const neutral = model.heatColor(null, 3);
  assert.equal(model.heatColor(0, 3), neutral);
  assert.equal(model.heatColor(-0.001, 3), neutral);
  assert.match(model.heatColor(1, 3), /--chart-up/);
  assert.match(model.heatColor(-1, 3), /--chart-down/);
  assert.notEqual(model.heatColor(1, 3), model.heatColor(2, 3));
  assert.equal(model.heatColor(3, 3), model.heatColor(12, 3));
  assert.equal(model.heatColor(15, 45), model.heatColor(1, 3));
});

test("the map grows with the number of stocks within readable bounds", () => {
  assert.equal(model.heatmapHeight(358, 900, false), 358 * 4);
  assert.equal(model.heatmapHeight(1200, 900, false), 675);
  assert.equal(model.heatmapHeight(1200, 100, false), 660);
  assert.equal(model.heatmapHeight(1200, 41, true), 640);
});

test("proxy passes a valid payload through and turns anything else into 503", async () => {
  let body = payload();
  let ok = true;
  let url;
  const { GET } = load(
    "app/api/market/heatmap/route.ts",
    {
      "next/server": {
        NextResponse: { json: (data, init) => ({ data, status: init.status ?? 200 }) },
      },
      "@/lib/marketHeatmap": model,
      "@/lib/heatmapGroups": groups,
    },
    {
      fetch: async (target) => {
        url = target;
        return { ok, json: async () => body };
      },
    },
  );
  const asking = (query) => ({
    signal: new AbortController().signal,
    nextUrl: new URL(`https://kolvex.example/api/market/heatmap${query}`),
  });
  const request = asking("");
  assert.equal((await GET(request)).data, body);
  assert.equal(url, "https://backend.example/api/v1/market/heatmap?period=1d");
  assert.equal((await GET(asking("?period=1y"))).status, 503, "one-day data is not a year's");
  assert.equal(url, "https://backend.example/api/v1/market/heatmap?period=1y");
  body = payload({ period: "1y", start_date: "2025-12-17" });
  assert.equal((await GET(asking("?period=1y"))).data, body);
  body = payload();
  assert.equal((await GET(asking("?group=theme"))).status, 503, "industries are not themes");
  assert.equal(url, "https://backend.example/api/v1/market/heatmap?period=1d&group=theme");
  body = payload({ group: "theme" });
  assert.equal((await GET(asking("?group=theme"))).data, body);
  body = payload();
  ok = false;
  assert.equal((await GET(request)).status, 503);
  ok = true;
  body = { industries: [] };
  assert.equal((await GET(request)).status, 503);
});

test("theme opinions are read through the public proxy without a session", async () => {
  let sessions = 0;
  const calls = [];
  const { GET } = load(
    "app/api/youtube-opinions/[...path]/route.ts",
    {
      "next/server": {
        NextResponse: { json: (data, init) => ({ data, status: init?.status ?? 200 }) },
      },
      "@/lib/supabase/server": {
        createServerSupabaseClient: async () => {
          sessions += 1;
          return { auth: { getSession: async () => ({ data: { session: null } }) } };
        },
      },
    },
    {
      fetch: async (url, init) => {
        calls.push([url, init.headers.Authorization]);
        return { ok: true, status: 200, json: async () => ({ stocks: [] }) };
      },
    },
  );
  const response = await GET(
    { nextUrl: new URL("https://kolvex.example/api/youtube-opinions/themes/memory") },
    { params: Promise.resolve({ path: ["themes", "memory"] }) },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [
    ["https://backend.example/api/v1/youtube-opinions/themes/memory", undefined],
  ]);
  assert.equal(sessions, 0);
});

test("the App keeps the same treemap algorithm", () => {
  const algorithm = (source) =>
    source
      .split("/** Heatmap tile colour")[0]
      .replace(/,(\s*[)\]}])/g, "$1")
      .replace(/\s+/g, "");
  assert.equal(
    algorithm(read("lib/treemap.ts")),
    algorithm(read("../kolvex-mobile/src/lib/treemap.ts")),
  );
});
