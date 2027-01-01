// The four-week earnings schedule, company announcements and the "why did it move" answer.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { BACKEND_CONFIG, backendConfig } = require("./helpers/backend-config.cjs");

function load(file, mocks = {}, globals = {}) {
  const module = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  vm.runInNewContext(
    ts.transpileModule(source, {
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
const plain = (value) => JSON.parse(JSON.stringify(value));
const NextResponse = { json: (data, init = {}) => ({ data, status: init.status ?? 200 }) };

const calendar = load("lib/earningsCalendar.ts", {
  "./marketEvents": load("lib/marketEvents.ts"),
});
const report = (symbol, date, session = null) => ({ symbol, date, session });

test("weeks are named from today's date", () => {
  const label = (monday, today) => plain(calendar.weekLabel(monday, today));
  assert.deepEqual(label("2026-12-28", "2027-01-01"), ["This week", "本周"]);
  assert.deepEqual(label("2026-12-28", "2026-12-28"), ["This week", "本周"]);
  assert.deepEqual(label("2026-12-28", "2027-01-03"), ["This week", "本周"]);
  assert.deepEqual(label("2026-12-21", "2027-01-01"), ["Last week", "上周"]);
  assert.deepEqual(label("2027-01-04", "2027-01-01"), ["Next week", "下周"]);
  assert.deepEqual(label("2027-01-04", "2027-01-03"), ["Next week", "下周"]);
  assert.deepEqual(label("2027-01-11", "2027-01-01"), ["Week of Jan 11", "1月11日当周"]);
});

test("a week's reports group by day, then before open, after close and unknown", () => {
  const [week, next] = calendar.scheduleWeeks({ start_date: "2027-01-11", weeks: 2 });
  assert.deepEqual([week[0], week[6], next[0]], ["2027-01-11", "2027-01-17", "2027-01-18"]);
  const days = calendar.reportDays(
    [
      report("JPM", "2027-01-14", "pre"),
      report("BLK", "2027-01-14"),
      report("NFLX", "2027-01-14", "post"),
      report("C", "2027-01-14", "pre"),
      report("BAC", "2027-01-15", "pre"),
      report("GS", "2027-01-19", "pre"),
    ],
    week,
  );
  assert.deepEqual(
    plain(days).map((day) => [
      day.day,
      day.count,
      day.groups.map((group) => [group.session, group.reports.map((row) => row.symbol)]),
    ]),
    [
      [
        "2027-01-14",
        4,
        [
          ["pre", ["JPM", "C"]],
          ["post", ["NFLX"]],
          [null, ["BLK"]],
        ],
      ],
      ["2027-01-15", 1, [["pre", ["BAC"]]]],
    ],
  );
});

test("the schedule proxy passes valid data and turns anything else into 503", async () => {
  let body = { start_date: "2026-12-28", weeks: 4, reports: [] };
  let ok = true;
  let url;
  const { GET } = load(
    "app/api/market/earnings-calendar/route.ts",
    { "next/server": { NextResponse }, "@/lib/earningsCalendar": calendar },
    {
      fetch: async (target) => {
        url = target;
        return { ok, json: async () => body };
      },
    },
  );
  const request = { signal: new AbortController().signal };
  assert.equal((await GET(request)).data, body);
  assert.equal(url, "https://backend.example/api/v1/market/earnings-calendar");
  ok = false;
  assert.equal((await GET(request)).status, 503);
  ok = true;
  body = { reports: [] };
  assert.equal((await GET(request)).status, 503);
});

test("an announcement is described by its items, never left blank", () => {
  const { announcementLabels } = load("lib/companyAnnouncements.ts");
  const zh = (form, items) => announcementLabels({ form, items }).map((label) => label[1]);
  assert.deepEqual(plain(zh("8-K", ["2.02", "9.01"])), ["公布经营业绩"]);
  assert.deepEqual(plain(zh("8-K", ["1.01", "1.02", "2.03", "9.01"])), [
    "签订重大协议",
    "终止重大协议",
    "新增债务或类似义务",
  ]);
  assert.deepEqual(plain(zh("S-3ASR")), ["登记发行证券"]);
  assert.deepEqual(plain(zh("6-K", [])), ["境外公司临时公告"]);
  assert.deepEqual(plain(zh("8-K", ["9.01"])), ["临时报告"]);
});

test("a reason is only accepted with a linked source", () => {
  const { isMoveReason } = load("lib/moveReason.ts");
  const answer = {
    session: "2026-12-31",
    change_percent: -2.6,
    found: true,
    reason: "Because.",
    sources: [{ title: "A", link: "https://example.com/a" }],
  };
  assert.equal(isMoveReason(answer), true);
  assert.equal(isMoveReason({ ...answer, sources: [] }), false);
  assert.equal(isMoveReason({ ...answer, reason: "" }), false);
  assert.equal(isMoveReason({ ...answer, sources: [{ link: "javascript:alert(1)" }] }), false);
  assert.equal(isMoveReason({ ...answer, found: false, reason: "", sources: [] }), true);
  assert.equal(isMoveReason(null), false);
});

test("asking for a reason needs a session and keeps the server's error code", async () => {
  let token = null;
  const calls = [];
  const { POST } = load(
    "app/api/market/move-reason/[symbol]/route.ts",
    {
      "next/server": { NextResponse },
      "@/lib/supabase/server": {
        createServerSupabaseClient: async () => ({
          auth: {
            getSession: async () => ({ data: { session: token && { access_token: token } } }),
          },
        }),
      },
    },
    {
      fetch: async (url, init) => {
        calls.push([url, init.headers.Authorization]);
        return { ok: false, status: 429, json: async () => ({ detail: "ai_rate_limited" }) };
      },
    },
  );
  const request = { signal: new AbortController().signal, text: async () => "{}" };
  assert.equal((await POST(request, { params: { symbol: "MU" } })).status, 401);
  assert.equal(calls.length, 0);
  token = "t";
  const response = await POST(request, { params: { symbol: "MU" } });
  assert.deepEqual([response.status, response.data.error], [429, "ai_rate_limited"]);
  assert.deepEqual(calls, [["https://backend.example/api/v1/market/move-reason/MU", "Bearer t"]]);
  assert.equal((await POST(request, { params: { symbol: "../x" } })).status, 400);
});
