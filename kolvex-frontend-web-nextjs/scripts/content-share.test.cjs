const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const vm = require("node:vm");
const ts = require("typescript");

const ROOT = path.join(__dirname, "..");
function load(file, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path.join(ROOT, file), "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2017,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    { exports: module.exports, module, URLSearchParams, ...globals },
  );
  return module.exports;
}
const share = load("lib/contentShare.ts");

const chat = {
  id: "AbCdEf1234",
  kind: "chat",
  visibility: "public",
  locale: "zh",
  locked: false,
  created_at: "2026-11-19T10:00:00Z",
  card: {
    v: 1,
    title: "NVDA 基本面怎么样？",
    summary: "",
    tickers: [],
    data: {
      question: "NVDA 基本面怎么样？",
      answer:
        "## 结论\n\n**毛利率** 75%，见 [财报](https://x.test)。\n\n| 指标 | 数值 |\n| --- | --- |\n| 收入 | 94% |",
    },
  },
};

test("share ids and URLs", () => {
  assert.ok(share.isShareId("AbCdEf1234"));
  assert.ok(!share.isShareId("../etc/pw"));
  assert.equal(
    share.shareUrl("AbCdEf1234", "http://localhost:3000/"),
    "http://localhost:3000/share/AbCdEf1234",
  );
});

test("themed share links reuse the snapshot id and capture the effective site palette", () => {
  const theme = load("lib/shareTheme.ts", {
    require(name) {
      if (name === "./themePalettes") return load("lib/themePalettes.ts");
      if (name === "./contentShare") return share;
      throw new Error(name);
    },
    document: {
      documentElement: {
        classList: { contains: (value) => value === "dark" },
        getAttribute: (name) => (name === "data-dark-palette" ? "mono" : null),
      },
    },
  });
  const id = theme.themedShareId(chat.id, theme.readShareTheme());
  assert.equal(id, "AbCdEf1234~dark-mono");
  assert.equal(theme.parseShareId(id).id, chat.id);
  assert.equal(theme.parseShareId(id).theme.mode, "dark");
  assert.equal(theme.parseShareId(id).theme.palette, "mono");
  assert.equal(theme.parseShareId(chat.id).theme, null);
  assert.equal(theme.parseShareId(chat.id + "~dark-custom"), null);
  assert.equal(theme.parseShareId(id + "~light-green"), null);
});

test("both export formats can resolve their colors for every website palette", async () => {
  const { THEME_PALETTES } = load("lib/themePalettes.ts");
  const { shareImageColors } = load("app/share/[id]/imageColors.ts", { require, process });
  for (const [mode, palettes] of Object.entries(THEME_PALETTES)) {
    for (const palette of palettes) {
      const colors = await shareImageColors({ mode, palette });
      for (const value of Object.values(colors)) assert.match(value, /^rgb\(\d+, \d+, \d+\)$/);
    }
  }
  const mono = await shareImageColors({ mode: "dark", palette: "mono" });
  assert.equal(mono.background, "rgb(0, 0, 0)");
  assert.equal(mono.foreground, "rgb(255, 255, 255)");
  assert.equal(mono.accent, "rgb(245, 245, 245)");
  const deepsea = await shareImageColors({ mode: "dark", palette: "deepsea" });
  assert.equal(deepsea.background, "rgb(2, 6, 23)");
  assert.equal(deepsea.accent, "rgb(14, 165, 233)");
});

test("markdown becomes readable text for chat apps", () => {
  assert.equal(
    share.markdownToText(chat.card.data.answer),
    "结论\n\n毛利率 75%，见 财报。\n\n指标 · 数值\n收入 · 94%",
  );
});

test("a chart block becomes its title and values in shared text, never JSON", () => {
  const chart = (json) => "前文\n\n```chart\n" + json + "\n```\n\n后文";
  const spec =
    '{"type":"bar","title":"近14天博主意见条数","unit":"条","items":[{"label":"NVDA","value":20},{"label":"AMD","value":"12"},{"label":"MU","value":null}]}';
  assert.equal(
    share.markdownToText(chart(spec)),
    "前文\n\n近14天博主意见条数\nNVDA · 20条\nAMD · 12条\n\n后文",
  );
  assert.equal(share.markdownToText(chart('{"items": [')), "前文\n\n后文");
  const shared = {
    ...chat,
    card: { ...chat.card, data: { ...chat.card.data, answer: chart(spec) } },
  };
  for (const text of [
    share.shareText(shared, true, "u"),
    share.shareSummary(shared, true),
    share.sharePosterContent(shared).body,
  ]) {
    assert.match(text, /NVDA · 20条/);
    assert.doesNotMatch(text, /[{}"]|chart/);
  }
});

test("headline and text name the source and the link", () => {
  assert.equal(share.shareHeadline(chat, true), "Kolvex AI 回答：NVDA 基本面怎么样？");
  const text = share.shareText(chat, true, "https://kolvex.app/share/AbCdEf1234");
  assert.match(text, /问：NVDA 基本面怎么样？/);
  assert.match(text, /在 Kolvex 查看：https:\/\/kolvex.app\/share\/AbCdEf1234$/);
  const opinion = {
    ...chat,
    kind: "opinion",
    card: {
      ...chat.card,
      tickers: ["TSLA"],
      author: { name: "博主" },
      source: { platform: "youtube", url: "https://www.youtube.com/watch?v=abcdefghijk" },
      data: { sentiment: "bullish", summary: "看好交付" },
    },
  };
  assert.equal(share.shareHeadline(opinion, true), "博主 · TSLA · 看多");
  assert.equal(share.shareHeadline(opinion, false), "博主 · TSLA · Bullish");
  assert.match(share.shareText(opinion, true, "u"), /原始来源：https:\/\/www.youtube.com/);
});

test("signed-in shares use the same teaser for both the owner and signed-out readers", () => {
  const locked = {
    ...chat,
    kind: "options_candidate",
    visibility: "signed_in",
    locked: true,
    card: {
      ...chat.card,
      title: "TSLA $400 Call · 2026-12-04",
      summary: "Private summary",
      tickers: ["TSLA"],
      data: { thesis_zh: "Private thesis" },
    },
  };
  for (const value of [locked, { ...locked, locked: false }]) {
    const message = "期权异动 · TSLA $400 Call · 2026-12-04\n\n登录 Kolvex 查看详情";
    assert.equal(share.shareText(value, true, "u"), message + "\n\nu");
    const [x] = share.shareSocialLinks("u", value, true);
    assert.equal(new URL(x.href).searchParams.get("text"), message);
    assert.equal(share.shareSummary(value, false), "Sign in to Kolvex to read the details");
  }
});

test("social composer links include a content excerpt and the original share URL", () => {
  const url = "https://kolvex.app/share/AbCdEf1234";
  const links = share.shareSocialLinks(url, chat, true);
  assert.deepEqual(JSON.parse(JSON.stringify(links.map((link) => new URL(link.href).hostname))), [
    "twitter.com",
    "service.weibo.com",
    "t.me",
    "api.whatsapp.com",
    "www.facebook.com",
  ]);
  for (const platform of ["x", "telegram", "whatsapp"]) {
    const params = new URL(links.find((link) => link.id === platform).href).searchParams;
    assert.match(params.get("text"), /毛利率 75%/);
    assert.equal(
      platform === "whatsapp" ? params.get("text").split("\n").at(-1) : params.get("url"),
      url,
    );
  }
  const long = { ...chat, card: { ...chat.card, summary: "中文".repeat(300) } };
  const [x] = share.shareSocialLinks(url, long, true);
  const text = new URL(x.href).searchParams.get("text");
  assert.match(text, /中文.+…$/u);
  assert.ok(Array.from(text).length <= 127);
});

test("share metadata replaces the homepage image for Open Graph and X", async () => {
  const seo = load("lib/seo.ts", { URL });
  const page = load("app/share/[id]/page.tsx", {
    require(name) {
      if (["next/navigation", "react/jsx-runtime", "@/components/share/SharedPage"].includes(name))
        return {};
      if (name === "@/lib/contentShare") return share;
      if (name === "@/lib/seo") return seo;
      if (name === "./data") return { getSharePresentation: async () => ({ share: chat }) };
      throw new Error(name);
    },
  });
  for (const id of [chat.id, chat.id + "~dark-mono"]) {
    const metadata = await page.generateMetadata({ params: { id } });
    const expected = `https://kolvex.app/share/${id}/opengraph-image`;
    assert.equal(metadata.openGraph.images[0].url, expected);
    assert.equal(metadata.twitter.images[0].url, expected);
    assert.match(metadata.description, /毛利率 75%/);
  }
});

test("portrait image uses a single headline, bounded original excerpt and public link", () => {
  const title = "SpaceX 算力协议";
  const poster = share.sharePosterContent({
    ...chat,
    kind: "person_update",
    card: {
      ...chat.card,
      title: `马斯克：${title}`,
      author: { name: "马斯克" },
      tickers: ["SPCX", "GOOGL", "NVDA", "TSLA", "AMD"],
      data: { summary: "首段\n\n" + "原文".repeat(250) },
    },
  });
  assert.equal(poster.title, title);
  assert.equal(poster.author, "马斯克");
  assert.match(poster.body, /^首段 原文.+…$/u);
  assert.equal(Array.from(poster.body).length, 340);
  assert.equal(poster.tickers.join(","), "SPCX,GOOGL,NVDA,TSLA");
  assert.equal(poster.url, "kolvex.app/share/AbCdEf1234");
});

test("person update share headline keeps an existing author prefix once", () => {
  const title = "马斯克：SpaceX 算力协议";
  assert.equal(
    share.shareHeadline(
      { kind: "person_update", card: { ...chat.card, title, author: { name: "马斯克" } } },
      true,
    ),
    title,
  );
});

test("portrait image uses the sign-in teaser for a locked share", () => {
  const poster = share.sharePosterContent({
    ...chat,
    kind: "options_candidate",
    locale: "en",
    visibility: "signed_in",
    locked: true,
    card: { ...chat.card, title: "NVDA Call", data: { thesis_en: "Private thesis" } },
  });
  assert.match(poster.title, /NVDA Call/);
  assert.equal(poster.body, "Sign in to Kolvex to read the details");
});

test("portrait image embeds approved avatars and skips locked or unapproved sources", async () => {
  const sharp = require("sharp");
  const source = fs.readFileSync(path.join(ROOT, "public/person-updates/jensen-huang.jpg"));
  const calls = [];
  const assets = load("app/share/[id]/image/assets.ts", {
    Buffer,
    URL,
    AbortSignal,
    process,
    require(name) {
      if (name === "node:https") {
        return {
          get(url, _options, resolve) {
            calls.push(url.href);
            const redirected = url.pathname.endsWith("/redirect");
            queueMicrotask(() =>
              resolve(
                Object.assign(Readable.from([source]), {
                  statusCode: redirected ? 302 : 200,
                  headers: { "content-type": "image/jpeg", location: "https://example.test" },
                }),
              ),
            );
            return new EventEmitter();
          },
        };
      }
      if (name === "sharp") return { default: sharp };
      if (name === "@/lib/brandAssets") return load("lib/brandAssets.ts");
      if (name === "@/lib/personUpdates") return load("lib/personUpdates.ts");
      return require(name);
    },
  });
  const withPhoto = (avatar_url) => ({
    ...chat,
    kind: "x_post",
    card: { ...chat.card, author: { name: "作者", avatar_url } },
  });
  const allowed = withPhoto("https://pbs.twimg.com/profile_images/avatar.jpg");
  assert.equal(await assets.loadShareAvatar(withPhoto("https://example.test/avatar.jpg")), null);
  assert.equal(await assets.loadShareAvatar({ ...allowed, locked: true }), null);
  assert.equal(calls.length, 0);
  const photo = await assets.loadShareAvatar(allowed);
  const profile = "https://thumb.wikimedia.org/profile/portrait.jpg";
  const personShare = {
    ...withPhoto("https://pbs.twimg.com/unused.jpg"),
    kind: "person_update",
    card: {
      ...allowed.card,
      author: {
        name: "特朗普",
        name_en: "Donald Trump",
        avatar_url: "https://pbs.twimg.com/unused.jpg",
        profile_avatar_url: profile,
      },
    },
  };
  assert.equal(await assets.loadShareAvatar(personShare), photo);
  assert.equal(await assets.loadShareAvatar(withPhoto("https://pbs.twimg.com/redirect")), null);
  assert.deepEqual(calls, [
    "https://pbs.twimg.com/profile_images/avatar.jpg",
    profile,
    "https://pbs.twimg.com/redirect",
  ]);
  assert.match(photo, /^data:image\/png;base64,/);
  const metadata = await sharp(Buffer.from(photo.split(",")[1], "base64")).metadata();
  assert.deepEqual([metadata.width, metadata.height], [144, 144]);
});

test("brief share text keeps the whole issue, unclipped", () => {
  const long = "段落".repeat(800);
  const brief = {
    id: "BrIeF12345",
    kind: "brief",
    visibility: "public",
    locale: "zh",
    locked: false,
    created_at: "2026-11-29T22:00:00Z",
    card: {
      v: 1,
      title: "感恩节周史诗级反弹收官",
      summary: "美股周末休市",
      tickers: [],
      source: { platform: "kolvex", path: "/dashboard/briefs?type=evening&date=2026-11-29" },
      data: {
        subtitle: "美股周末休市",
        body: `## 本周复盘\n\n${long}\n\n### 黄金\n\n**短期影响**：避险\n\n---\n\n仅供参考`,
      },
    },
  };
  assert.equal(share.shareHeadline(brief, true), "感恩节周史诗级反弹收官");
  const text = share.shareText(brief, true, "https://kolvex.app/share/BrIeF12345");
  assert.ok(text.includes(long));
  assert.ok(text.includes("本周复盘") && !text.includes("## "));
  assert.ok(text.includes("短期影响：避险"));
  assert.ok(text.endsWith("在 Kolvex 查看：https://kolvex.app/share/BrIeF12345"));
  assert.ok(Array.from(share.shareSummary(brief, true)).length <= 150);
});
