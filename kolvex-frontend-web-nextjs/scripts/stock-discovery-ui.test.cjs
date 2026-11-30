// Component state/locale contracts. Browser geometry and Radix keyboard QA are separate.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const vm = require("node:vm");
const ts = require("typescript");
const { FORMAT, format } = require("./helpers/format.cjs");
const now = Date.parse("2026-10-29T16:00:00Z");
class FixedDate extends Date {
  static now() {
    return now;
  }
}
function source(file) {
  return ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
}
function model(file, mocks = {}) {
  const module = new Module(file);
  module.require = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw new Error(name);
  };
  module._compile(source(file), file);
  return module.exports;
}
const discovery = model("lib/stockDiscovery.ts", {
  [FORMAT]: format,
  "./socialBuzz": model("lib/socialBuzz.ts"),
  "./chart/quote": model("lib/chart/quote.ts"),
  "./opinionDates": model("lib/opinionDates.ts"),
  "./decision": model("lib/decision.ts"),
});
const board = (patch) => ({
  items: [
    {
      symbol: "PLTR",
      name: "Palantir",
      changePercent: 8,
      volumeMultiple: 3,
      sessionDate: "2026-10-29",
    },
  ],
  sessionDate: "2026-10-29",
  fetchedAt: "2026-10-29T16:00:00Z",
  unavailable: false,
  partial: false,
  stale: false,
  ...patch,
});

function fixture(
  query,
  {
    locale = "zh",
    selected = board(),
    error = null,
    refreshing = false,
    loading = false,
    ready = true,
    ranking = null,
  } = {},
) {
  let rankingRetries = 0,
    requested,
    quoteInterval,
    enabled,
    url;
  const element = (type, props) => ({ type, props });
  const resource = {
    data: { source: "Yahoo Finance", movers: selected, active: selected },
    error,
    refreshing,
    loading,
    refresh() {
      rankingRetries++;
    },
  };
  const mocks = {
    react: {
      useMemo: (fn) => fn(),
      useCallback: (fn) => fn,
      useEffect() {},
      useRef: (current) => ({ current }),
      useState: (value) => {
        if (typeof value === "function") return [value(), () => {}];
        if (typeof value === "boolean") return [ready, () => {}];
        return [value === null ? ranking : value, () => {}];
      },
    },
    "react/jsx-runtime": { jsx: element, jsxs: element },
    "next/navigation": {
      usePathname: () => "/dashboard",
      useSearchParams: () => new URLSearchParams(query),
    },
    "next/link": { default: "Link" },
    "@/components/layout/navItems": { SEARCH_HREF: "/dashboard/search" },
    "@/components/ui/filter-sheet": { FilterSheet: "FilterSheet" },
    "@/components/ui/input": { Input: "Input" },
    "@/components/ui/button": { Button: "Button" },
    "@/components/ui/select": {
      Select: "Select",
      SelectTrigger: "SelectTrigger",
      SelectValue: "SelectValue",
      SelectContent: "SelectContent",
      SelectItem: "SelectItem",
    },
    "@/components/ui/list-card": {
      ListColumnHeader: "ListColumnHeader",
      ListRows: "ListRows",
      ListRow: "ListRow",
      ListLoadMore: "ListLoadMore",
    },
    "@/components/ui/segmented-control": { SegmentedControl: "SegmentedControl" },
    "@/components/ui/content-loading": {
      ContentLoading: "ContentLoading",
      PendingValue: "PendingValue",
    },
    "@/components/decision/StockRowsSkeleton": { StockRowsSkeleton: "StockRowsSkeleton" },
    "@/lib/productFeatures": { isProductFeatureEnabled: () => false },
    "@/lib/stockDiscovery": discovery,
    "@/hooks/useMarketQuotes": {
      useMarketQuotes: (symbols, _enabled, _token, interval) => {
        requested = symbols;
        quoteInterval = interval;
        return { quotes: {}, loading: false, unavailable: false };
      },
    },
    "@/hooks/useWatchlist": {
      useWatchlist: () => ({ watchlist: [], ready: true, userId: null, error: null }),
    },
    "@/hooks/useMarketDiscovery": {
      useMarketDiscovery: (value) => {
        enabled = value;
        return resource;
      },
    },
    "@/hooks/useSocialBuzz": {
      useSocialBuzz: () => ({
        social: {},
        reddit: { error: null },
        x: { error: null },
        loading: false,
        retry() {},
      }),
    },
    "@/lib/socialBuzz": model("lib/socialBuzz.ts"),
    "@/lib/marketObservations": { MARKET_RANGES: [{ key: "1D", en: "1D", zh: "1天" }] },
    "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
    "./shared": {
      useCopy: () => (en, zh) => (locale === "zh" ? zh : en),
      money: () => "—",
      Panel: "Panel",
      Empty: "Empty",
    },
  };
  const module = { exports: {} };
  vm.runInNewContext(source("components/decision/StockObservationList.tsx"), {
    module,
    exports: module.exports,
    Date: FixedDate,
    Intl,
    URLSearchParams,
    window: {
      location: { search: query },
      history: {
        replaceState: (_state, _title, next) => {
          url = next;
        },
      },
    },
    localStorage: { setItem() {} },
    require: (name) => mocks[name] ?? {},
  });
  const tree = module.exports.default({
    range: "1D",
    catalogue: { data: null, loading: false },
    held: { tickers: [], loading: false },
    onRetry() {},
  });
  const nodes = [];
  function walk(value) {
    if (Array.isArray(value)) return value.forEach(walk);
    if (value == null || value === false) return;
    nodes.push(value);
    if (typeof value === "object") {
      walk(value.props?.children);
      walk(value.props?.action);
    }
  }
  walk(tree);
  return {
    nodes,
    text: nodes.filter((value) => typeof value === "string").join(" "),
    requested,
    quoteInterval,
    enabled,
    rankingRetries: () => rankingRetries,
    url: () => url,
  };
}

test("new scope renders dated reasons, only requests visible quotes and preserves detail return", () => {
  const h = fixture("stocks=movers&stockSearch=Palantir&stockRows=20");
  assert.equal(h.enabled, true);
  assert.deepEqual(h.requested, ["PLTR"]);
  assert.match(h.text, /2026-10-29 · 涨跌 \+8.00%/);
  const link = h.nodes.find(
    (node) => node.type === "Link" && node.props.href.startsWith("/dashboard/market/"),
  );
  assert.ok(link.props.href.startsWith("/dashboard/market/PLTR?from="));
  const from = new URL(
    new URL(link.props.href, "https://test").searchParams.get("from"),
    "https://test",
  );
  assert.equal(from.searchParams.get("stocks"), "movers");
  assert.equal(from.searchParams.get("stockRows"), "20");
  assert.equal(from.searchParams.get("stockSearch"), "Palantir");
  assert.ok(
    h.nodes.some((node) => node.type === "SegmentedControl" && node.props.label === "股票列表"),
  );
});
test("quote-ranked lists pause polling until ranked and check wide candidate lists every minute", () => {
  const initial = fixture("stocks=core&stockSort=move");
  assert.ok(initial.requested.length > 10);
  assert.equal(initial.quoteInterval, 0);

  const ranking = {
    key: JSON.stringify(["core", "all", "all", "move", null, true]),
    applied: { symbols: initial.requested },
    pending: null,
  };
  assert.equal(fixture("stocks=core&stockSort=move", { ranking }).quoteInterval, 60_000);
  assert.equal(fixture("stocks=movers").quoteInterval, 15_000);
});

test("unavailable ranking shows retry and never displays the curated list as market movers", () => {
  const h = fixture("stocks=movers", {
    selected: board({ items: [], unavailable: true, partial: true }),
  });
  assert.match(h.text, /暂时无法加载这个榜单/);
  assert.equal(
    h.nodes.filter(
      (node) => node.type === "Link" && node.props.href.startsWith("/dashboard/market/"),
    ).length,
    0,
  );
  h.nodes.find((node) => node.type === "Button" && node.props.children === "重试").props.onClick();
  assert.equal(h.rankingRetries(), 1);
});
test("no volume candidates is an honest empty state with the full-day basis visible", () => {
  const h = fixture("stocks=active", { selected: board({ items: [] }) });
  assert.match(h.text, /暂无成交量达到全天日均1.5倍/);
  assert.match(h.text, /不是与平常同一时刻比较/);
  assert.doesNotMatch(h.text, /暂时无法加载/);
});
test("refresh errors retain dated entries and retry targets the ranking resource", () => {
  const h = fixture("stocks=movers", { error: new Error("Offline") });
  assert.match(h.text, /榜单更新失败，保留上次应用的排名/);
  assert.match(h.text, /涨跌 \+8.00%/);
  h.nodes.find((node) => node.type === "Button" && node.props.children === "重试").props.onClick();
  assert.equal(h.rankingRetries(), 1);
});
test("stale and partial states are explained; retry is disabled while refreshing", () => {
  const h = fixture("stocks=active", { selected: board({ stale: true }), refreshing: true });
  assert.match(h.text, /最多15分钟内的榜单快照/);
  assert.equal(
    h.nodes.find((node) => node.type === "Button" && node.props.children === "重试榜单").props
      .disabled,
    true,
  );
  assert.match(
    fixture("stocks=movers", { selected: board({ partial: true }) }).text,
    /部分来源榜单暂不可用/,
  );
});
test("English scope controls and reasons localize without changing URL identifiers", () => {
  const h = fixture("stocks=active", { locale: "en" });
  assert.match(h.text, /Volume \/ 3M daily avg 3.00×/);
  const scope = h.nodes.find((node) => node.type === "SegmentedControl");
  assert.ok(scope.props.options.some((option) => option.label === "Creator buzz"));
  scope.props.onChange("creators");
  assert.equal(h.url(), "/dashboard?stocks=creators&stockSort=heat");
});
test("initial loading renders the canonical loading state and core scope avoids discovery fetch", () => {
  assert.ok(
    fixture("stocks=movers", { loading: true, selected: board({ items: [] }) }).nodes.some(
      (node) => node.type === "StockRowsSkeleton",
    ),
  );
  assert.equal(fixture("stocks=core").enabled, false);
});

test("stock watch links to global search and keeps list search and dropdowns in the filter modal", () => {
  const h = fixture("stocks=creators&stockSort=heat");
  const header = h.nodes.find((node) => node.type === "Panel").props.action;
  const actions = header.props.children.find((node) => node.type === "div").props.children;
  const search = actions.find((node) => node?.props.children?.type === "Link");
  assert.equal(search.props.children.props.href, "/dashboard/search");
  const filter = actions.find((node) => node?.type === "FilterSheet");
  assert.equal(filter.props.allScreens, true);

  const input = h.nodes.find((node) => node.type === "Input" && node.props.id === "stock-search");
  input.props.onChange({ target: { value: "NVDA" } });
  assert.equal(new URL(h.url(), "https://test").searchParams.get("stockSearch"), "NVDA");

  const source = h.nodes.find(
    (node) => node.type === "Select" && node.props.children[0].props.id === "stock-source",
  );
  assert.ok(source);
  source.props.onValueChange("reddit");
  assert.equal(new URL(h.url(), "https://test").searchParams.get("stockSource"), "reddit");
  assert.ok(
    h.nodes.some((node) => node.type === "SelectTrigger" && node.props.id === "stock-sort"),
  );
  assert.ok(
    fixture("stocks=core").nodes.some(
      (node) => node.type === "SelectTrigger" && node.props.id === "stock-sector",
    ),
  );
});
