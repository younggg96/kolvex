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
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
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

test("markdown becomes readable text for chat apps", () => {
  assert.equal(
    share.markdownToText(chat.card.data.answer),
    "结论\n\n毛利率 75%，见 财报。\n\n指标 · 数值\n收入 · 94%",
  );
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

test("locked shares never leak a body into the copied text", () => {
  const locked = {
    ...chat,
    kind: "options_candidate",
    locked: true,
    card: { ...chat.card, tickers: ["NVDA"], data: {} },
  };
  assert.equal(share.shareText(locked, true, "u").split("\n\n").length, 2);
});

test("social links only prefill the composer", () => {
  const links = share.shareSocialLinks("https://kolvex.app/share/AbCdEf1234", "标题");
  assert.deepEqual(JSON.parse(JSON.stringify(links.map((link) => new URL(link.href).hostname))), [
    "twitter.com",
    "service.weibo.com",
    "t.me",
    "api.whatsapp.com",
    "www.facebook.com",
  ]);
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
