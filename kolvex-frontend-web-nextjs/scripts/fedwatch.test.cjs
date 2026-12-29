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
            ListToolbar: ({ children }) => React.createElement("div", null, children),
            ListEmptyState: ({ title, action }) => React.createElement("div", null, title, action),
          };
        if (name === "react/jsx-runtime" || name === "lucide-react") return require(name);
        if (name === "react") return React;
        if (name === "@/lib/utils") return { cn: (...names) => names.filter(Boolean).join(" ") };
        if (name === "./FedDecisionCard")
          return load("components/decision/FedDecisionCard.tsx", dependencies);
        if (name === "./FedMeetingOddsList")
          return load("components/decision/FedMeetingOddsList.tsx", dependencies);
        if (name === "./shared")
          return { useCopy: () => (en, zh) => (dependencies.locale === "en" ? en : zh) };
        if (name === "@/hooks/useCachedResource")
          return { useCachedResource: () => ({ ...dependencies.resource, refresh: () => {} }) };
        if (name === "@/hooks/useVisiblePolling") return { useVisiblePolling: () => {} };
        if (name === "@/lib/fedwatch") return load("lib/fedwatch.ts");
        if (name === "./FedRatePathChart")
          return {
            default: ({ meetings }) =>
              React.createElement("figure", { "data-path": meetings.length }),
          };
        if (name === "@/components/ui/info-tip")
          return { InfoTip: ({ label }) => React.createElement("button", { "aria-label": label }) };
        if (name === "@/components/ui/button")
          return {
            Button: ({ children, onClick, variant, size, ...props }) =>
              React.createElement("button", props, children),
          };
        if (name === "@/components/ui/content-loading")
          return {
            ContentLoading: ({ label }) => React.createElement("p", { role: "status" }, label),
          };
        throw Error(name);
      },
    },
  );
  return module.exports;
}

test("proxy rejects anonymous access before calling the backend", async () => {
  const proxy = load("app/api/market/fedwatch/route.ts", {
    fetch: () => {
      throw Error("unexpected fetch");
    },
  });
  assert.equal((await proxy.GET()).status, 401);
});
test("proxy forwards session and preserves private upstream stale data", async () => {
  let sent;
  const proxy = load("app/api/market/fedwatch/route.ts", {
    session: { access_token: "test-session" },
    fetch: async (url, options) => {
      sent = { url, ...options };
      return Response.json({ status: "stale", probabilities: { cut: 0 }, outcomes: [] });
    },
  });
  const response = await proxy.GET();
  assert.equal(sent.url, "https://backend.example/api/v1/market/fedwatch");
  assert.equal(sent.headers.Authorization, "Bearer test-session");
  assert.equal(sent.cache, "no-store");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal((await response.json()).status, "stale");
});
test("proxy fails closed for upstream failure or invalid body", async () => {
  for (const upstream of [
    Response.json({}, { status: 500 }),
    Response.json({ probabilities: {} }),
  ]) {
    const proxy = load("app/api/market/fedwatch/route.ts", {
      session: { access_token: "test-session" },
      fetch: async () => upstream,
    });
    assert.equal((await proxy.GET()).status, 503);
  }
});
test("client cancels requests and retains authentication failure status", async () => {
  const controller = new AbortController();
  const client = load("lib/fedwatch.ts", {
    fetch: async (url, options) => {
      assert.equal(options.signal, controller.signal);
      assert.equal(options.cache, "no-store");
      return Response.json({}, { status: 401 });
    },
  });
  await assert.rejects(client.getFedWatch(controller.signal), (error) => error.status === 401);
});
function render(resource, locale = "zh") {
  const { default: Component } = load("components/decision/FedCutChart.tsx", { resource, locale });
  return renderToStaticMarkup(React.createElement(Component));
}
test("panel displays genuine zero odds, stale label and source time in both languages", () => {
  const data = {
    status: "stale",
    meeting_date: "2026-12-09",
    as_of: "2026-11-27T18:55:07Z",
    current_target: { lower_bp: 375, upper_bp: 400 },
    probabilities: { cut: 0, cut_25: 0, cut_50_plus: 0, unchanged: 1.4, hike: 98.6 },
    outcomes: [
      { lower_bp: 375, upper_bp: 400, probability: 1.4 },
      { lower_bp: 400, upper_bp: 425, probability: 98.6 },
    ],
  };
  for (const locale of ["zh", "en"]) {
    const html = render({ data }, locale);
    assert.match(html, /0\.0%/);
    assert.match(html, /98\.6%/);
    assert.match(html, /2026-12-09/);
    assert.match(html, /CME FedWatch/);
    assert.match(html, /data-toolbar.*refresh/);
    assert.match(html, locale === "en" ? /Interest rate outlook/ : /利率走势/);
    assert.doesNotMatch(html, /降息概率|rate cut probability/);
    assert.match(html, /CT/);
    assert.match(html, locale === "en" ? /Data is stale/ : /数据已过期/);
    assert.doesNotMatch(html, /iframe|Polymarket/);
  }
});
test("loading and failure remain distinct from zero odds with retry action", () => {
  assert.match(render({ loading: true }), /正在获取 FedWatch 数据/);
  const html = render({ error: Error("offline") });
  assert.match(html, /数据暂不可用/);
  assert.match(html, /重试/);
  assert.doesNotMatch(html, /0\.0%/);
  assert.match(render({ error: { status: 401 } }), /请登录/);
});

const meetings = [
  {
    meeting_date: "2026-12-09",
    expected_bp: 412.1,
    outcomes: [
      { lower_bp: 375, upper_bp: 400, probability: 1.6 },
      { lower_bp: 400, upper_bp: 425, probability: 98.4 },
      { lower_bp: 425, upper_bp: 450, probability: 0 },
    ],
  },
  {
    meeting_date: "2027-01-27",
    expected_bp: 428.3,
    outcomes: [
      { lower_bp: 375, upper_bp: 400, probability: 0.5 },
      { lower_bp: 400, upper_bp: 425, probability: 33.9 },
      { lower_bp: 425, upper_bp: 450, probability: 65.6 },
    ],
  },
];
test("meeting grid keeps every meeting and drops ranges no meeting prices", () => {
  const { meetingGrid, mostLikely } = load("lib/fedwatch.ts");
  const grid = meetingGrid({
    current_target: { lower_bp: 375, upper_bp: 400 },
    outcomes: [],
    meetings: [
      ...meetings,
      { ...meetings[1], meeting_date: "2027-03-17", outcomes: meetings[1].outcomes.slice(1) },
    ],
  });
  assert.deepEqual([...grid.columns], [375, 400, 425]);
  assert.deepEqual([...grid.rows[2].cells], [null, 33.9, 65.6]);
  assert.equal(mostLikely(meetings[1].outcomes).lower_bp, 425);
  const fallback = meetingGrid({
    meeting_date: "2026-12-09",
    current_target: { lower_bp: 375, upper_bp: 400 },
    outcomes: meetings[0].outcomes,
    meetings: null,
  });
  assert.equal(fallback.rows.length, 1);
});
test("phone odds list drops zero and unpriced ranges and opens the next meeting", () => {
  const { meetingOutcomes, meetingGrid } = load("lib/fedwatch.ts");
  assert.deepEqual(
    [...meetingOutcomes([375, 400, 425], [null, 0, 65.6])].map((item) => ({ ...item })),
    [{ lower_bp: 425, upper_bp: 450, probability: 65.6 }],
  );
  const { default: List } = load("components/decision/FedMeetingOddsList.tsx", {});
  const html = renderToStaticMarkup(
    React.createElement(List, {
      ...meetingGrid({ current_target: { lower_bp: 375, upper_bp: 400 }, outcomes: [], meetings }),
      currentLower: 375,
    }),
  );
  assert.equal(html.match(/aria-expanded="true"/g).length, 1);
  assert.equal(html.match(/aria-expanded="false"/g).length, 1);
  assert.match(html, /aria-expanded="true"[^>]*>.*?2026-12-09.*?最可能 4\.00–4\.25%.*?98\.4%/);
  assert.match(html, /3\.75–4\.00%<span[^>]*>当前/);
  assert.doesNotMatch(html, />0\.0%/);
});
test("panel shows the rate path and every meeting when CME lists them", () => {
  const data = {
    status: "ready",
    meeting_date: "2026-12-09",
    as_of: "2026-11-28T12:43:39Z",
    current_target: { lower_bp: 375, upper_bp: 400 },
    probabilities: { cut: 0, cut_25: 0, cut_50_plus: 0, unchanged: 1.6, hike: 98.4 },
    outcomes: meetings[0].outcomes,
    meetings,
  };
  for (const locale of ["zh", "en"]) {
    const html = render({ data }, locale);
    assert.match(html, /data-path="2"/);
    assert.match(html, /2027-01-27/);
    assert.match(html, /65\.6%/);
    assert.match(html, locale === "en" ? /Expected rate path/ : /利率路径预期/);
  }
  const single = render({ data: { ...data, meetings: null } });
  assert.doesNotMatch(single, /data-path/);
  assert.match(single, /98\.4%/);
});
test("days until a meeting count New York calendar days", () => {
  const { daysUntilMeeting } = load("lib/fedwatch.ts");
  // 04:30 UTC is still the previous evening in New York.
  assert.equal(daysUntilMeeting("2027-01-27", new Date("2026-12-30T04:30:00Z")), 29);
  assert.equal(daysUntilMeeting("2027-01-27", new Date("2027-01-27T18:00:00Z")), 0);
  assert.equal(daysUntilMeeting("2027-01-27", new Date("2027-01-28T18:00:00Z")), -1);
});
test("decision picture names the most likely move and fills each column to its odds", () => {
  const snapshot = (lower_bp, odds) => ({
    status: "ready",
    current_target: { lower_bp: 400, upper_bp: 425 },
    probabilities: { cut_25: odds.cut, cut_50_plus: 0, ...odds },
    outcomes: [{ lower_bp, upper_bp: lower_bp + 25, probability: 82.7 }],
  });
  const hike = snapshot(425, { cut: 0, unchanged: 17.3, hike: 82.7 });
  const html = render({ data: hike });
  assert.match(html, /加息 25 基点/);
  assert.match(html, /4\.00–4\.25%.*4\.25–4\.50%/);
  for (const height of ["0%", "17.3%", "82.7%"]) assert.ok(html.includes(`height:${height}`));
  assert.match(render({ data: hike }, "en"), /Hike 25 bp/);
  const cut = snapshot(350, { cut: 82.7, unchanged: 17.3, hike: 0 });
  assert.match(render({ data: cut }), /降息 50 基点/);
  const hold = snapshot(400, { cut: 10, unchanged: 82.7, hike: 7.3 });
  assert.doesNotMatch(render({ data: hold }), /加息 \d+ 基点/);
});
