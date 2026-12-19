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
  ok = false;
  assert.equal((await GET(request)).status, 503);
  ok = true;
  body = { industries: [] };
  assert.equal((await GET(request)).status, 503);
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
