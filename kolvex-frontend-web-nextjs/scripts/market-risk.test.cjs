const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function compile(file) {
  const module = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const load = (id) => (id.startsWith("./") ? compile(`lib/${id.slice(2)}.ts`) : require(id));
  vm.runInNewContext(output, { module, exports: module.exports, require: load, console });
  return module.exports;
}

const risk = compile("lib/marketRisk.ts");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

const context = compile("lib/marketContext.ts");
const plain = (value) => JSON.parse(JSON.stringify(value));

test("linked history keeps one row per scored session and leaves gaps", () => {
  const scored = [
    { date: "2026-12-24", score: 40 },
    { date: "2026-12-28", score: 38 },
  ];
  const linked = context.linkContext(scored, [
    { date: "2026-12-23", spx: 1 },
    { date: "2026-12-28", spx: 7418.97, fear_greed: 52.2 },
    { date: "2026-12-29", fear_greed: 60 },
  ]);
  assert.deepEqual(plain(linked), [
    { date: "2026-12-24", score: 40 },
    { date: "2026-12-28", score: 38, spx: 7418.97, fear_greed: 52.2 },
  ]);
  assert.equal(context.valueSpan(linked, "spx").first.date, "2026-12-28");
  assert.equal(context.valueSpan(linked, "above_50"), null);
  assert.equal(context.sharePercent([1, 4]), 25);
  assert.equal(context.bullBearSpread({ bullish: 41.5, bearish: 33.2 }), 8.3);
  assert.equal(context.bullBearSpread({ bullish: 28.8, bearish: 53.3 }), -24.5);
});

test("the comparison keeps only sessions inside the calendar range", () => {
  const points = ["2026-02-27", "2026-02-28", "2026-03-31"].map((date) => ({ date }));
  const dates = (range) => Array.from(context.pointsInRange(points, range), (p) => p.date);
  assert.deepEqual(dates("1M"), ["2026-02-28", "2026-03-31"]);
  assert.deepEqual(
    dates("MAX"),
    points.map((p) => p.date),
  );
  assert.equal(context.pointsInRange([], "1Y").length, 0);
});

test("narrow rallies are days the index rose while more stocks fell", () => {
  const points = [
    { date: "2026-12-21", spx: 100, ndx: 100, up: 1, down: 9 },
    { date: "2026-12-22", spx: 101, ndx: 99, up: 4, down: 6 },
    { date: "2026-12-23", spx: 102, ndx: 100, up: 6, down: 4 },
    { date: "2026-12-24", spx: 103, ndx: 101 },
    { date: "2026-12-28", ndx: 102, up: 4, down: 6 },
    { date: "2026-12-29", spx: 104, ndx: 101, up: 4, down: 6 },
  ];
  // The first day has nothing before it, and a missing close or count is never guessed.
  assert.deepEqual(plain(context.narrowRallies(points, "SPX")), ["2026-12-22"]);
  assert.deepEqual(plain(context.narrowRallies(points, "NDX")), ["2026-12-28"]);
});

test("a signed axis is even on both sides and holds every value", () => {
  assert.equal(context.signedLimit([352, -727]), 800);
  assert.equal(context.signedLimit([-24.5, 8.3]), 40);
  assert.equal(context.signedLimit([-95]), 100);
  assert.equal(context.signedLimit([]), 1);
});

test("asset comparison starts every line at zero on the first shared session", () => {
  const compared = context.compareReturns(
    [
      { date: "2020-04-17", spx: 90, gold: 1700 },
      { date: "2020-04-20", spx: 95, gold: 1700, wti: -36.98 },
      { date: "2020-04-21", spx: 100, gold: 1600, wti: 8 },
      { date: "2020-04-22", spx: 110, gold: null, wti: 12 },
      { date: "2020-04-23", spx: 90, gold: 1760, wti: -4 },
    ],
    ["spx", "dxy", "wti", "gold"],
  );
  assert.equal(compared.start, "2020-04-21");
  assert.deepEqual(plain(compared.keys), ["spx", "wti", "gold"]);
  assert.deepEqual(
    plain(compared.rows).map((row) => [row.wti, row.gold === undefined, Math.round(row.spx)]),
    [
      [0, false, 0],
      [50, true, 10],
      [-150, false, -10],
    ],
  );
  assert.equal(context.compareReturns([{ date: "2026-12-28", spx: 1 }], ["gold"]), null);
});

test("missing values stay missing, never zero", () => {
  assert.equal(risk.formatMetric(null, "index_points"), "—");
  assert.equal(risk.formatMetric(26.6234, "index_points"), "26.62");
  assert.equal(risk.formatMetric(1.043922, "ratio"), "1.044");
  assert.equal(risk.metricChange({ value: 20, previous_value: null }), null);
  assert.equal(risk.metricChange({ value: 20, previous_value: 25 }), -5);
});

test("term structure shape", () => {
  assert.equal(risk.termStructureShape(26.6, 25.5), "backwardation");
  assert.equal(risk.termStructureShape(15, 17), "contango");
  assert.equal(risk.termStructureShape(null, 17), null);
});

test("stage spans merge consecutive sessions", () => {
  const spans = risk.stageSpans([
    { date: "2026-11-02", stage: "stable" },
    { date: "2026-11-03", stage: "stable" },
    { date: "2026-11-04", stage: "stress_acceleration" },
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(spans)), [
    { stage: "stable", start: "2026-11-02", end: "2026-11-03" },
    { stage: "stress_acceleration", start: "2026-11-04", end: "2026-11-04" },
  ]);
});

test("term crosses mark only closes that change side of 1", () => {
  const day = (date, vix, vix3m) => ({ date, score: 50, vix, vix3m });
  const crosses = risk.termCrosses([
    day("d1", 21, 20), // starting side only
    day("d2", 20, 20), // exactly 1 keeps the side
    day("d3", 22, 20),
    day("d4", null, 20),
    day("d5", 18, 20),
    day("d6", 20, 20),
    day("d7", 17, 20),
    day("d8", 25, 20),
  ]);
  assert.deepEqual(plain(crosses), [
    { date: "d5", score: 50, ratio: 0.9, direction: "down" },
    { date: "d8", score: 50, ratio: 1.25, direction: "up" },
  ]);
  assert.deepEqual(plain(risk.termCrosses([])), []);
});

test("cross markers are never worded as trades", () => {
  const view = read("components/market-risk/MarketRiskView.tsx");
  assert.match(view, /不是买卖信号/);
  assert.doesNotMatch(view, /买入点|卖出点|"Buy"|"Sell"/);
});

test("indicator bands and score levels share the risk scale and recovery is distinct", () => {
  const scale = ["positive", "warning", "elevated", "negative"];
  assert.deepEqual(["normal", "watch", "elevated", "critical"].map(risk.statusTone), scale);
  assert.equal(risk.statusTone(null), "muted");
  assert.deepEqual(["low", "moderate", "elevated", "high", "extreme"].map(risk.levelTone), [
    ...scale,
    "negative",
  ]);
  assert.deepEqual(
    [...risk.STAGE_ORDER.map((s) => risk.stageTone(s))],
    ["positive", "warning", "negative", "recovery"],
  );
});

test("feature is experimental, routed under the dashboard and in the nav", () => {
  const features = read("lib/productFeatures.ts");
  assert.match(
    features,
    /id: "marketRisk",[\s\S]*?experimental: true,[\s\S]*?"\/dashboard\/market-risk"/,
  );
  assert.match(read("components/layout/navItems.ts"), /featureId: "marketRisk"/);
  // Alerts stay retired: the page links to no alert or notification route.
  assert.doesNotMatch(
    read("components/market-risk/MarketRiskView.tsx"),
    /\/dashboard\/(alerts|notifications)/,
  );
});

test("view uses tokens, not hard-coded colours", () => {
  assert.doesNotMatch(read("components/market-risk/MarketRiskView.tsx"), /#[0-9a-fA-F]{3,6}\b/);
});

test("CTA is exposed through the experimental market risk feature and signed-in proxy", () => {
  const features = compile("lib/productFeatures.ts").PRODUCT_FEATURES;
  const risk = features.find((item) => item.id === "marketRisk");
  assert.ok(risk.experimental && risk.routePrefixes.includes("/dashboard/cta"));
  assert.ok(risk.apiPrefixes.includes("/api/market-risk"));
  // It lives in the markets page's own tab; the old route forwards there.
  assert.match(
    read("components/decision/Market.tsx"),
    /<TabsContent value="cta"[^>]*>\s*<CtaView \/>/,
  );
  assert.match(read("app/dashboard/cta/page.tsx"), /redirect\("\/dashboard\?tab=cta"\)/);
  assert.doesNotMatch(read("components/layout/navItems.ts"), /\/dashboard\/cta/);
  assert.match(read("components/market-risk/CtaView.tsx"), /\/api\/market-risk\/cta\//);
});

test("sentiment lives in its own markets tab, not on the risk page", () => {
  assert.match(
    read("components/decision/Market.tsx"),
    /<TabsContent value="sentiment"[^>]*>\s*<SentimentView toolbar=\{toolbar\} \/>/,
  );
  const tab = read("components/market-risk/SentimentView.tsx");
  const page = read("components/market-risk/MarketRiskView.tsx");
  for (const part of ["MarketBackdrop", "TermStructure"]) {
    assert.match(tab, new RegExp(`<${part}\\b`));
    assert.doesNotMatch(page, new RegExp(`<${part}\\b`));
  }
});

test("every sentiment reading has a trend, all driven by the tab's one range", () => {
  const tab = read("components/market-risk/SentimentView.tsx");
  const market = read("components/decision/Market.tsx");
  assert.match(tab, /<MarketToolbarControls toolbar=\{toolbar\}>\s*<RangeSwitch /);
  assert.match(tab, /pointsInRange\(facts\?\.points \?\? \[\], range\)/);
  assert.match(tab, /pointsInRange\(volatility\.data\.points, range\)/);
  // The toolbar row holds the switch, so phones must not hide it on this tab.
  assert.doesNotMatch(market, /RISK_TABS\.has\(tab\)\) &&\s*"max-md:hidden"/);
  const backdrop = read("components/market-risk/MarketBackdrop.tsx");
  const shown = backdrop.slice(0, backdrop.indexOf("export function LinkedHistory"));
  assert.equal(shown.match(/<TrendLines\b/g).length, 5);
  assert.equal(shown.match(/<SignedColumns\b/g).length, 2);
  assert.match(read("components/market-risk/TermStructure.tsx"), /<TrendLines points=\{history\}/);
});

test("the pages use the theme colour, neutrals and one danger colour", () => {
  const palette = compile("components/market-risk/palette.ts");
  const tones = ["positive", "warning", "elevated", "negative", "recovery"];
  assert.deepEqual(
    tones.filter((tone) => palette.markColor(tone).includes("--negative")),
    ["negative"],
  );
  assert.deepEqual(
    plain(risk.STAGE_ORDER.filter((stage) => palette.stageFill(stage).includes("--negative"))),
    ["stress_acceleration"],
  );
  const { FEAR_GREED_BANDS } = compile("lib/fearGreed.ts");
  assert.deepEqual(plain(FEAR_GREED_BANDS.map((band) => palette.moodTone(band.rating))), [
    "negative",
    "negative",
    "warning",
    "positive",
    "positive",
  ]);
  assert.equal(new Set(risk.STAGE_ORDER.map((stage) => palette.stageFill(stage))).size, 4);
  for (const file of [
    "palette.ts",
    "MarketRiskView.tsx",
    "MarketBackdrop.tsx",
    "TermStructure.tsx",
    "SentimentView.tsx",
    "TrendLines.tsx",
    "MoodBar.tsx",
  ])
    assert.doesNotMatch(read(`components/market-risk/${file}`), /--risk-|text-risk-|--compare-/);
});
