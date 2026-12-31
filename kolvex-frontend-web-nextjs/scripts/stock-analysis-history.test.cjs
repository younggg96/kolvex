const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const ts = require("typescript");
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((y, n) => {
    resolve = y;
    reject = n;
  });
  return { promise, resolve, reject };
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
class HistoryError extends Error {
  constructor(status) {
    super("history error");
    this.status = status;
  }
}
function compile(file, mocks) {
  const m = { exports: {} };
  const clientCache = require("./helpers/client-cache.cjs")();
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2020,
      },
    }).outputText,
    {
      module: m,
      exports: m.exports,
      URLSearchParams,
      require: (key) =>
        key === "@/lib/clientCache"
          ? clientCache
          : key === "@/hooks/useCachedResource"
            ? {
                useCachedResource: () => ({
                  data: undefined,
                  loading: true,
                  error: null,
                  refresh() {},
                }),
              }
            : mocks[key],
      AbortController,
      Date,
      console,
    },
  );
  return m.exports;
}
function fixture(api) {
  let index = 0;
  const slots = [],
    pending = [];
  const equal = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const react = {
    useState(initial) {
      const i = index++;
      if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
      return [slots[i], (v) => (slots[i] = typeof v === "function" ? v(slots[i]) : v)];
    },
    useRef(initial) {
      const i = index++;
      if (!(i in slots)) slots[i] = { current: initial };
      return slots[i];
    },
    useCallback(fn, deps) {
      const i = index++;
      if (!slots[i] || !equal(slots[i].deps, deps)) slots[i] = { deps, fn };
      return slots[i].fn;
    },
    useEffect(fn, deps) {
      const i = index++;
      if (!slots[i] || !equal(slots[i].deps, deps)) {
        const old = slots[i];
        slots[i] = { deps };
        pending.push(() => {
          old?.cleanup?.();
          slots[i].cleanup = fn();
        });
      }
    },
  };
  const module = compile("components/decision/AnalysisHistory.tsx", {
    react: react,
    "@/hooks/useAuth": { useAuth: () => ({ user: { id: "me" } }) },
    "react/jsx-runtime": {},
    "@/components/ui/button": {},
    "@/lib/i18n": {},
    "./shared": {},
    "@/lib/stockAnalysisHistory": { ...api, HistoryError },
  });
  return {
    render(ticker = "NVDA", kind = "technical") {
      index = 0;
      return module.useStockHistory(ticker, kind);
    },
    effects() {
      pending.splice(0).forEach((fn) => fn());
    },
  };
}
const version = (id, extra = {}) => ({
  id,
  user_id: "me",
  is_owner: true,
  ticker: "NVDA",
  kind: "technical",
  created_at: "2026-10-09T00:00:00Z",
  payload: { summary: id },
  request: {},
  bars: [],
  ...extra,
});

test("history stays pending from the first render until an empty response has settled", async () => {
  const pending = deferred();
  const h = fixture({ getStockAnalysisHistory: () => pending.promise });
  assert.equal(h.render().busy, true);
  h.effects();
  assert.equal(h.render().busy, true);
  pending.resolve({ items: [], current: null, total: 0 });
  await tick();
  assert.equal(h.render().busy, false);
  assert.equal(h.render().total, 0);
  assert.equal(h.render().error, null);
});

test("switching ticker or author scope is pending before effects run, without showing previous results", async () => {
  const pending = deferred();
  const current = version("saved");
  const h = fixture({
    getStockAnalysisHistory: (ticker) =>
      ticker === "NVDA"
        ? Promise.resolve({ items: [current], current, total: 1 })
        : pending.promise,
  });
  h.render();
  h.effects();
  await tick();
  assert.equal(h.render().selected.id, "saved");
  const next = h.render("AAPL");
  assert.equal(next.busy, true);
  assert.equal(next.selected, null);
  assert.equal(next.items.length, 0);
  h.effects();
  pending.resolve({ items: [], current: null, total: 0 });
  await tick();
  const loaded = h.render("AAPL");
  assert.equal(loaded.busy, false);
  loaded.setScope("mine");
  assert.equal(h.render("AAPL").busy, true);
});

test("failed initial history request exits loading with an error instead of a successful empty state", async () => {
  const h = fixture({
    getStockAnalysisHistory: async () => {
      throw new HistoryError(503);
    },
  });
  h.render();
  h.effects();
  await tick();
  const state = h.render();
  assert.equal(state.busy, false);
  assert.equal(state.error, 503);
  assert.equal(state.selected, null);
});

test("refresh loads the saved current version, selecting old versions does not write the head", async () => {
  const current = version("new"),
    old = version("old");
  let writes = 0;
  const h = fixture({
    getStockAnalysisHistory: async () => ({ items: [current, old], current, total: 2 }),
    activateStockAnalysis: async () => {
      writes++;
    },
  });
  h.render();
  h.effects();
  await tick();
  let state = h.render();
  assert.equal(state.selected.id, "new");
  await state.select(old);
  state = h.render();
  assert.equal(state.selected.id, "old");
  assert.equal(state.current.id, "new");
  assert.equal(writes, 0);
});
test("a slow response for the previous ticker cannot replace the new ticker data", async () => {
  const slow = deferred(),
    fast = deferred();
  const h = fixture({
    getStockAnalysisHistory: (t) => (t === "NVDA" ? slow.promise : fast.promise),
  });
  h.render("NVDA");
  h.effects();
  h.render("AAPL");
  h.effects();
  fast.resolve({ items: [version("aapl")], current: version("aapl"), total: 1 });
  await tick();
  slow.resolve({ items: [version("nvda")], current: version("nvda"), total: 1 });
  await tick();
  assert.equal(h.render("AAPL").selected.id, "aapl");
});
test("activation conflict reloads the current pointer and leaves the old version selected", async () => {
  let calls = 0;
  const old = version("old"),
    newer = version("newer");
  const h = fixture({
    getStockAnalysisHistory: async () => ({
      items: [old, newer],
      current: calls++ ? newer : old,
      total: 2,
    }),
    activateStockAnalysis: async () => {
      throw new HistoryError(409);
    },
  });
  h.render();
  h.effects();
  await tick();
  let state = h.render();
  await state.select(newer);
  state = h.render();
  await state.activate();
  state = h.render();
  assert.equal(state.current.id, "newer");
  assert.equal(state.error, 409);
  assert.equal(state.selected.id, "newer");
});
test("failed history refresh keeps the last saved analysis available", async () => {
  let fail = false;
  const old = version("saved");
  const h = fixture({
    getStockAnalysisHistory: async () => {
      if (fail) throw new HistoryError(503);
      return { items: [old], current: old, total: 1 };
    },
  });
  h.render();
  h.effects();
  await tick();
  fail = true;
  await h.render().load();
  const state = h.render();
  assert.equal(state.selected.id, "saved");
  assert.equal(state.error, 503);
  assert.equal(state.busy, false);
});
test("returning to a loaded drawing snapshot cancels an older detail request", async () => {
  const slow = deferred(),
    current = version("current"),
    old = version("old", { bars: undefined });
  const h = fixture({
    getStockAnalysisHistory: async () => ({ items: [current, old], current, total: 2 }),
    getStockAnalysisVersion: () => slow.promise,
  });
  h.render();
  h.effects();
  await tick();
  const pending = h.render().select(old);
  await h.render().select(current);
  slow.resolve(version("old"));
  await pending;
  assert.equal(h.render().selected.id, "current");
  assert.equal(h.render().busy, false);
});
test("drawing generation keeps previous versions switchable and paging preserves the selection", async () => {
  const old = version("old", { kind: "drawings" }),
    fresh = version("fresh", { kind: "drawings" }),
    older = version("older", { kind: "drawings" });
  let generated = false,
    writes = 0;
  const h = fixture({
    getStockAnalysisHistory: async (ticker, kind, offset) => {
      assert.equal(kind, "drawings");
      return {
        items: offset ? [older] : generated ? [fresh, old] : [old],
        current: generated ? fresh : old,
        total: generated ? 3 : 1,
      };
    },
    activateStockAnalysis: async () => {
      writes++;
      return old;
    },
  });
  const render = () => h.render("NVDA", "drawings");
  render();
  h.effects();
  await tick();
  generated = true;
  await render().load(0, "fresh");
  assert.deepEqual(
    Array.from(render().items, (item) => item.id),
    ["fresh", "old"],
  );
  await render().select(old);
  await render().load(2);
  assert.equal(render().selected.id, "old");
  assert.equal(render().current.id, "fresh");
  assert.equal(writes, 0);
  assert.deepEqual(
    Array.from(render().items, (item) => item.id),
    ["fresh", "old", "older"],
  );
  await render().activate();
  assert.equal(render().current.id, "old");
  assert.equal(writes, 1);
});
test("old drawings retain original time/price coordinates and stable identifiers", () => {
  const { analysisDrawings } = compile("components/youtube/aiDrawings.ts", {});
  const result = {
    version_id: "saved",
    generated_at: "2026-10-01",
    view: { end: "2026-09-30" },
    levels: [{ kind: "support", price: 140 }],
    trendlines: [
      {
        kind: "resistance",
        start: { date: "2026-09-01", price: 170 },
        end: { date: "2026-09-10", price: 165 },
      },
    ],
    fib: { from: { date: "2026-09-01", price: 100 }, to: { date: "2026-09-30", price: 150 } },
  };
  const one = analysisDrawings(result, (k) => k),
    two = analysisDrawings(result, (k) => k);
  assert.equal(one[0].points[0].time, Date.parse("2026-09-30"));
  assert.equal(one[1].points[1].price, 165);
  assert.equal(one[2].type, "fib");
  assert.equal(one[0].id, two[0].id);
});

test("PriceChart keeps text analysis and AI overlays in independent history channels", async () => {
  let cursor = 0;
  const slots = [],
    effects = [],
    calls = [];
  let stored = [];
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
      return [slots[i], (v) => (slots[i] = typeof v === "function" ? v(slots[i]) : v)];
    },
    useRef(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = { current: initial };
      return slots[i];
    },
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useEffect: (fn) => effects.push(fn),
  };
  const payload = (price, id, setup) => ({
    version_id: id,
    summary: id,
    interval: "1d",
    view: { end: "2026-10-01" },
    levels: [{ kind: "support", price }],
    trendlines: [],
    fib: null,
    ...(setup ? { setup } : {}),
  });
  const plan = {
    name: "Retest",
    direction: "bullish",
    entry_low: 105,
    entry_high: 107,
    invalidation: 100,
    targets: [115],
    risk_reward: 1.5,
  };
  const technical = version("text", { payload: payload(100, "text", plan) });
  const drawn = version("lines", { kind: "drawings", payload: payload(200, "lines") });
  const state = (kind) => ({
    items: [],
    total: 0,
    busy: false,
    error: null,
    current: kind === "technical" ? technical : drawn,
    selected: kind === "technical" ? technical : drawn,
    load: async () => calls.push(kind),
    select: async () => {},
    activate: async () => {},
  });
  const drawingModule = compile("components/youtube/aiDrawings.ts", {});
  const element = (type, props) => ({ type, props });
  const chartRange = compile("lib/chart/range.ts", { "./graph": {}, "@/lib/stockApi": {} });
  const h = compile("components/youtube/PriceChart.tsx", {
    react,
    "react/jsx-runtime": { jsx: element, jsxs: element, Fragment: "fragment" },
    "date-fns": require("date-fns"),
    "@/components/ui/dialog": {
      Dialog: "dialog",
      DialogClose: "close",
      DialogContent: "content",
      DialogDescription: "description",
      DialogTitle: "title",
    },
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/tabs": {
      Tabs: "tabs",
      TabsList: "tablist",
      TabsTrigger: "tabtrigger",
      TabsContent: "tabcontent",
    },
    "lucide-react": { X: "icon" },
    "@/lib/youtubeOpinionsApi": { getYouTubeStockDetail: async () => ({ opinions: [] }) },
    "./chartDrawings": {
      useSyncedDrawings: () => ({
        drawings: stored,
        setDrawings: (next) => (stored = next),
        status: "synced",
      }),
    },
    "@/components/decision/SavedAnalysisData": { default: "data" },
    "@/components/decision/AnalysisHistory": {
      default: "history",
      useStockHistory: (_, kind) => state(kind),
    },
    "@/hooks/useChartAiJobs": {
      useChartAiJobs: () => ({
        analysis: { status: "idle" },
        drawings: { status: "idle" },
        busy: false,
        clear: () => {},
      }),
    },
    "./aiDrawings": drawingModule,
    "./removedAiDrawings": compile("components/youtube/removedAiDrawings.ts", {}),
    "./chart/ChartView": { default: "chart" },
    "./chart/TechnicalFocusSelector": { default: "focus" },
    "@/lib/technicalFocus": {
      DEFAULT_TECHNICAL_FOCUS: { categories: ["levels"], custom_scenarios: [] },
    },
    // Real range mapping: PriceChart derives its yfinance params from the selected range.
    "@/lib/chart/range": chartRange,
    "@/lib/chart/events": compile("lib/chart/events.ts", {}),
    "@/components/ui/date-range-picker": { DateRangePicker: "daterange" },
  });
  const props = {
    symbol: "NVDA",
    range: "3M",
    from: "",
    to: "",
    opinions: [],
    formatDate: (v) => v,
    t: (k) => k,
  };
  const render = () => {
    cursor = 0;
    effects.length = 0;
    return h.default(props);
  };
  const tree = render();
  const chart = tree.props.children.find((node) => node?.type === "chart");
  assert.equal(chart.props.savedAnalysis.summary, "text");
  assert.equal(chart.props.drawings.filter((d) => d.group === "plan").length, 3);
  assert.equal(chart.props.drawings.find((d) => d.group === "levels").points[0].price, 200);
  assert.equal(chart.props.savedDrawings.summary, "lines");
  await chart.props.onAnalysisChange(payload(300, "new-text"));
  await tick();
  assert.deepEqual(calls, ["technical"]);
  await chart.props.onDrawingsChange(payload(400, "new-lines"));
  await tick();
  assert.deepEqual(calls, ["technical", "drawings"]);
  await chart.props.onDrawingsChange(null);
  const cleared = render().props.children.find((node) => node?.type === "chart");
  assert.equal(cleared.props.drawings.length, 0);
  assert.equal(cleared.props.savedAnalysis.summary, "text");
  const drawingSelector = (chart) => chart.props.focusControls.props.children[2].props.children[1];
  assert.equal(drawingSelector(cleared).props.hidden, true);
  await drawingSelector(cleared).props.history.select(drawn);
  const restored = render().props.children.find((node) => node?.type === "chart");
  assert.equal(restored.props.drawings.find((d) => d.group === "levels").points[0].price, 200);
  assert.equal(drawingSelector(restored).props.hidden, false);
  assert.equal(restored.props.savedAnalysis.summary, "text");

  // Deleting an AI line stores only a marker in the user's own drawings, and undo restores it.
  const chartNow = () => render().props.children.find((node) => node?.type === "chart");
  const levels = (chart) => chart.props.drawings.filter((d) => d.group === "levels").length;
  const without = (chart) => chart.props.drawings.filter((d) => d.group !== "levels");
  // Mid-drag updates never delete.
  restored.props.setDrawings(without(restored), null);
  assert.equal(stored.length, 0);
  chartNow().props.setDrawings(without(chartNow()));
  assert.equal(stored.length, 1);
  assert.equal(levels(chartNow()), 0);
  assert.equal(chartNow().props.drawings.filter((d) => d.group === "plan").length, 3);
  chartNow().props.undo();
  assert.equal(stored.length, 0);
  assert.equal(levels(chartNow()), 1);
  // Choosing the saved version again brings its deleted lines back.
  chartNow().props.setDrawings(without(chartNow()));
  assert.equal(levels(chartNow()), 0);
  await drawingSelector(chartNow()).props.history.select(drawn);
  assert.equal(levels(chartNow()), 1);
});

test("computed moving average paths and candle annotations preserve stored anchors", () => {
  const { analysisDrawings } = compile("components/youtube/aiDrawings.ts", {});
  const result = {
    version_id: "patterns",
    generated_at: "2026-10-09",
    view: { end: "2026-10-07" },
    levels: [],
    trendlines: [],
    fib: null,
    overlays: [
      {
        category: "moving_averages",
        label: "EMA20",
        shape: "line",
        direction: "neutral",
        points: [
          { date: "2026-10-01", price: 100 },
          { date: "2026-10-02", price: 101 },
          { date: "2026-10-03", price: 102 },
        ],
      },
      {
        category: "candlesticks",
        label: "Doji",
        shape: "area",
        direction: "neutral",
        points: [
          { date: "2026-10-06", price: 100 },
          { date: "2026-10-07", price: 104 },
        ],
      },
    ],
  };
  const drawings = analysisDrawings(result, (k) => k);
  assert.equal(drawings[0].type, "polyline");
  assert.equal(drawings[0].points.length, 3);
  assert.equal(drawings[0].points[1].time, Date.parse("2026-10-02"));
  assert.equal(drawings[1].type, "rect");
  assert.equal(drawings[1].label, "Doji");
  assert.equal(drawings[0].id, analysisDrawings(result, (k) => k)[0].id);
});

test("conditional plan lines come from analysis and drawings never draw a plan", () => {
  const { analysisDrawings, planDrawings } = compile("components/youtube/aiDrawings.ts", {});
  const result = {
    version_id: "plan",
    generated_at: "2026-10-09",
    view: { end: "2026-10-07" },
    levels: [],
    trendlines: [],
    fib: null,
    setup: {
      name: "Retest",
      direction: "bullish",
      entry_low: 105,
      entry_high: 107,
      invalidation: 100,
      targets: [115, 120],
      risk_reward: 1.5,
    },
  };
  assert.equal(analysisDrawings(result, (k) => k).length, 0);
  const drawings = planDrawings(result, (k) => k);
  assert.equal(drawings.length, 4);
  assert.deepEqual(
    Array.from(drawings, (d) => d.points[0].price),
    [106, 100, 115, 120],
  );
  assert.ok(drawings[0].label.includes("entryPoint"));
  assert.ok(drawings[1].label.includes("stop"));
  assert.ok(drawings[2].label.includes("target 1"));
  assert.ok(
    drawings.every(
      (d) =>
        d.type === "hline" &&
        d.source === "ai" &&
        d.group === "plan" &&
        d.points[0].time === Date.parse("2026-10-07"),
    ),
  );
  assert.equal(drawings[0].id, planDrawings(result, (k) => k)[0].id);
  assert.equal(planDrawings({ ...result, setup: null }, (k) => k).length, 0);
  const short = planDrawings(
    {
      ...result,
      setup: {
        ...result.setup,
        direction: "bearish",
        entry_low: 110,
        entry_high: 112,
        invalidation: 116,
        targets: [105, 100],
        risk_reward: 1.2,
      },
    },
    (k) => k,
  );
  assert.deepEqual(
    Array.from(short, (d) => d.points[0].price),
    [111, 116, 105, 100],
  );
});

test("shared results are readable but cannot activate another author version", async () => {
  const shared = version("shared", { user_id: "other", is_owner: false });
  let writes = 0;
  const h = fixture({
    getStockAnalysisHistory: async () => ({ items: [shared], current: shared, total: 1 }),
    activateStockAnalysis: async () => {
      writes++;
    },
  });
  h.render();
  h.effects();
  await tick();
  let state = h.render();
  assert.equal(state.selected.id, "shared");
  await state.activate();
  assert.equal(writes, 0);
});
test("mine filter resets paging and cannot be replaced by an old all-users response", async () => {
  const all = deferred();
  let calls = [];
  const mine = version("mine");
  const h = fixture({
    getStockAnalysisHistory: async (t, k, offset, signal, scope) => {
      calls.push({ offset, scope });
      return scope === "mine" ? { items: [mine], current: mine, total: 1 } : all.promise;
    },
  });
  h.render();
  h.effects();
  h.render().setScope("mine");
  h.render();
  h.effects();
  await tick();
  all.resolve({ items: [version("other")], current: version("other"), total: 1 });
  await tick();
  assert.equal(h.render().selected.id, "mine");
  assert.deepEqual(
    calls.map((c) => c.scope),
    ["all", "mine"],
  );
  assert.equal(calls[1].offset, 0);
});

test("removal markers are valid synced drawings and keep to their own AI version", () => {
  const h = compile("components/youtube/removedAiDrawings.ts", {});
  const plain = (value) => JSON.parse(JSON.stringify(value));
  const point = { time: 1_780_000_000_000, price: 100 };
  const ai = (id) => ({ id, type: "hline", points: [point], color: "rgb(1 2 3)", source: "ai" });
  const manual = { id: "m", type: "hline", points: [point], color: "rgb(1 2 3)" };
  const shown = [ai("ai-v1-level-0"), ai("ai-v1-level-1"), ai("ai-v2-plan-stop")];

  const stored = h.storedAfterEdit([manual], shown, [manual, shown[1]]);
  assert.deepEqual(plain(stored.map((d) => d.id)), ["m", "ai-v1-level-0", "ai-v2-plan-stop"]);
  // The backend accepts one finite anchor for an hline and an rgb() colour.
  assert.deepEqual(plain(stored[1]), {
    id: "ai-v1-level-0",
    type: "hline",
    points: [{ time: 0, price: 0 }],
    color: "rgb(0 0 0)",
    source: "ai",
  });
  assert.deepEqual(plain(h.keptAiDrawings(stored, shown).map((d) => d.id)), ["ai-v1-level-1"]);
  assert.deepEqual(plain(h.restoreAiVersion(stored, "v1").map((d) => d.id)), [
    "m",
    "ai-v2-plan-stop",
  ]);
  // AI drawings that early versions stored here are not markers and hide nothing.
  assert.equal(h.keptAiDrawings([shown[0]], shown).length, 3);
  const many = Array.from({ length: 150 }, (_, i) => ai(`ai-v3-level-${i}`));
  assert.equal(h.storedAfterEdit([], many, []).length, 100);
});
