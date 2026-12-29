const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, dependencies = {}) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    {
      module,
      exports: module.exports,
      fetch: dependencies.fetch,
      AbortSignal,
      Intl,
      Date,
      require(name) {
        if (name === "next/server") return { NextResponse: Response };
        if (name === "@/lib/config/backend") return { BACKEND_API_URL: "https://backend.example" };
        if (name === "@/lib/supabase/server")
          return {
            createServerSupabaseClient: async () => ({
              auth: { getSession: async () => ({ data: { session: dependencies.session } }) },
            }),
          };
        if (name === "react")
          return {
            ...React,
            useState: (initial) => [
              initial === false
                ? true
                : initial === "all"
                  ? (dependencies.symbol ?? initial)
                  : initial,
              () => {},
            ],
          };
        if (name === "react/jsx-runtime" || name === "lucide-react") return require(name);
        if (name === "./shared")
          return { useCopy: () => (en, zh) => (dependencies.locale === "en" ? en : zh) };
        if (name === "@/hooks/useCachedResource")
          return { useCachedResource: () => ({ ...dependencies.resource, refresh: () => {} }) };
        if (name === "@/hooks/useVisiblePolling") return { useVisiblePolling: () => {} };
        if (name === "@/lib/polymarketTech") return load("lib/polymarketTech.ts");
        if (name === "@/components/ui/button")
          return {
            Button: ({ children, onClick, variant, size, ...props }) =>
              React.createElement("button", props, children),
          };
        if (name === "@/components/ui/content-loading")
          return {
            ContentLoading: ({ label }) => React.createElement("p", { role: "status" }, label),
          };
        if (name === "@/components/ui/company-logo")
          return { default: ({ symbol }) => React.createElement("span", { "data-logo": symbol }) };
        if (name === "@/components/ui/select")
          return {
            Select: ({ children }) => React.createElement(React.Fragment, null, children),
            SelectTrigger: ({ children, ...props }) =>
              React.createElement("button", props, children),
            SelectValue: () => null,
            SelectContent: () => null,
            SelectItem: () => null,
          };
        if (name === "./MarketOddsPanel")
          return load("components/decision/MarketOddsPanel.tsx", dependencies);
        if (name === "./MarketToolbar")
          return {
            MarketToolbarControls: ({ children }) =>
              React.createElement("div", { "data-toolbar": true }, children),
            MarketInfoButton: ({ label, children }) =>
              React.createElement(
                "details",
                null,
                React.createElement("summary", null, label),
                children,
              ),
            MarketRefreshButton: () => React.createElement("button", null, "refresh"),
          };
        if (name === "@/components/ui/skeleton") return { Skeleton: () => null };
        if (name === "@/components/ui/list-card")
          return {
            ListCard: ({ children }) => React.createElement("div", null, children),
            ListRows: ({ children }) => React.createElement("ul", null, children),
            ListToolbar: ({ children }) => React.createElement("div", null, children),
            ListLoadMore: ({ children }) => React.createElement("button", null, children),
            ListEmptyState: ({ title, action }) => React.createElement("div", null, title, action),
            listFeedStaticRowClass: "row",
          };
        throw Error(name);
      },
    },
  );
  return module.exports;
}

const market = {
  id: "1",
  question: "NVIDIA earnings?",
  event_title: "NVIDIA earnings",
  symbols: ["NVDA"],
  source_url: "https://polymarket.com/event/nvidia-earnings",
  outcomes: [
    { label: "Yes", probability: 0 },
    { label: "No", probability: 100 },
  ],
  volume_24h_usd: null,
  ends_at: null,
  source_updated_at: null,
  fetched_at: "2026-11-27T09:00:00Z",
  status: "stale",
};
const snapshot = {
  status: "ready",
  markets: [market],
  fetched_at: "2026-11-27T09:00:00Z",
  tracked_symbols: ["NVDA"],
  failed_symbols: [],
  limited_symbols: [],
  refresh_minutes: 15,
};
function render(resource, locale = "zh", symbol = "all") {
  const { default: Component } = load("components/decision/PolymarketTechMarkets.tsx", {
    resource,
    locale,
    symbol,
  });
  return renderToStaticMarkup(React.createElement(Component));
}
test("private proxy rejects anonymous reads", async () => {
  const route = load("app/api/market/polymarket-tech/route.ts", {
    fetch: () => {
      throw Error("unexpected");
    },
  });
  assert.equal((await route.GET()).status, 401);
});
test("proxy forwards auth and preserves partial snapshots", async () => {
  let request;
  const route = load("app/api/market/polymarket-tech/route.ts", {
    session: { access_token: "test" },
    fetch: async (url, options) => {
      request = { url, ...options };
      return Response.json({ ...snapshot, status: "partial" });
    },
  });
  const response = await route.GET();
  assert.equal(request.url, "https://backend.example/api/v1/market/polymarket-tech");
  assert.equal(request.headers.Authorization, "Bearer test");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal((await response.json()).status, "partial");
});
test("invalid snapshots and upstream failures stay failures", async () => {
  for (const upstream of [Response.json({ status: "ready" }), Response.json({}, { status: 500 })]) {
    const route = load("app/api/market/polymarket-tech/route.ts", {
      session: { access_token: "test" },
      fetch: async () => upstream,
    });
    assert.equal((await route.GET()).status, 503);
  }
});
test("client passes cancellation and preserves status instead of making sample markets", async () => {
  const controller = new AbortController();
  const client = load("lib/polymarketTech.ts", {
    fetch: async (url, options) => {
      assert.equal(options.signal, controller.signal);
      return Response.json({}, { status: 401 });
    },
  });
  await assert.rejects(client.getPolymarketTech(controller.signal), (e) => e.status === 401);
});
test("rows preserve real zero, missing volume, original question and stale state in both locales", () => {
  for (const locale of ["zh", "en"]) {
    const html = render({ data: snapshot }, locale);
    assert.match(html, /NVIDIA earnings/);
    assert.match(html, /data-logo="NVDA"/);
    assert.match(html, /0\.0%/);
    assert.match(html, /100\.0%/);
    assert.match(html, /USD —/);
    assert.match(html, locale === "zh" ? /数据已过期/ : /Stale data/);
  }
});
test("stock filter ranks matching markets in snapshot order and identifies every matching company", () => {
  const data = {
    ...snapshot,
    tracked_symbols: ["NVDA", "MSFT", "AAPL"],
    markets: [
      market,
      { ...market, id: "2", question: "Microsoft earnings?", symbols: ["MSFT"] },
      { ...market, id: "3", question: "Microsoft vs Nvidia?", symbols: ["MSFT", "NVDA"] },
    ],
  };
  const html = render({ data }, "en", "MSFT");
  assert.doesNotMatch(html, /NVIDIA earnings\?/);
  assert.match(html, /Microsoft earnings\?.*Microsoft vs Nvidia\?/);
  assert.match(html, /data-logo="MSFT"/);
  assert.match(html, /data-logo="NVDA"/);
  assert.match(render({ data }, "en", "AAPL"), /Show all stocks/);
});
test("yes likelihood wording is symmetric around even odds", () => {
  const { yesLikelihood } = load("lib/polymarketTech.ts");
  for (const [value, expected] of [
    [0, "very-unlikely"],
    [4.9, "very-unlikely"],
    [5, "unlikely"],
    [39.9, "unlikely"],
    [40, "even"],
    [60, "even"],
    [60.1, "likely"],
    [95, "likely"],
    [95.1, "very-likely"],
    [100, "very-likely"],
  ])
    assert.equal(yesLikelihood(value), expected, String(value));
});
test("rows read Yes/No odds in words, leave other outcomes unworded and omit source details", () => {
  const withOutcomes = (outcomes) =>
    render({ data: { ...snapshot, markets: [{ ...market, outcomes }] } });
  const yesNo = withOutcomes([
    { label: "No", probability: 0.5 },
    { label: "Yes", probability: 99.5 },
  ]);
  assert.match(yesNo, /几乎会发生/);
  assert.doesNotMatch(yesNo, /来源详情|来源记录更新/);
  const named = withOutcomes([
    { label: "Apple", probability: 70 },
    { label: "Nvidia", probability: 30 },
  ]);
  assert.match(named, /Apple/);
  assert.doesNotMatch(named, /市场认为/);
});
test("missing probability remains unavailable", () => {
  const html = render({
    data: {
      ...snapshot,
      markets: [
        {
          ...market,
          outcomes: [
            { label: "Yes", probability: null },
            { label: "No", probability: null },
          ],
        },
      ],
    },
  });
  assert.match(html, /暂无概率/);
  assert.doesNotMatch(html, /0\.0%/);
});
test("loading, successful empty, source failure and partial failures have distinct recovery", () => {
  assert.match(render({ loading: true }), /正在获取预测事件/);
  assert.match(render({ data: { ...snapshot, markets: [] } }), /没有找到匹配/);
  assert.match(render({ error: Error("offline") }), /暂不可用/);
  assert.match(render({ error: Error("offline") }), /重试/);
  assert.match(
    render({ data: { ...snapshot, status: "partial", failed_symbols: ["NVDA"] } }),
    /部分数据源失败/,
  );
});
