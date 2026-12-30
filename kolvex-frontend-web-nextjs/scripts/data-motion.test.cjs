const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
function compile(file, stubs = {}) {
  const module = { exports: {} };
  const output = ts.transpileModule(read(file), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const load = (id) => stubs[id] ?? require(id);
  vm.runInNewContext(output, { module, exports: module.exports, require: load });
  return module.exports;
}
const cn = (...names) => names.filter(Boolean).join(" ");
const { RollingNumber } = compile("components/ui/rolling-number.tsx", {
  "@/lib/utils": { cn },
  "./reveal": { revealStep: (step) => ({ "--reveal-step": step }) },
});

test("a rolling figure is read out once, as the reported text", () => {
  const html = renderToStaticMarkup(
    React.createElement(RollingNumber, { text: "−1,234.50%", value: -1234.5 }),
  );
  assert.match(html, /<span class="sr-only[^"]*">−1,234\.50%<\/span><span aria-hidden="true">/);
  const visible = html.split('aria-hidden="true">')[1].replace(/<[^>]+>/g, "");
  assert.equal(visible, "−1,234.50%");
  assert.doesNotMatch(html, /digit-previous/, "nothing leaves on first appearance");
});

/** useChartMotion without a renderer: refs keep their place between calls. */
function chartMotion(reduced) {
  const refs = [];
  let i = 0;
  const { useChartMotion } = compile("hooks/useChartMotion.ts", {
    react: { useRef: (value) => (refs[i++] ??= { current: value }) },
    "@/lib/motion/spring": {
      SPRING_RESPONSE: { gentle: 0.3 },
      prefersReducedMotion: () => reduced,
      springDurationMs: () => 441,
      springEase: (t) => t,
    },
  });
  return (data) => {
    i = 0;
    return useChartMotion(data).isAnimationActive;
  };
}

test("charts move for new data only, and never under reduced motion", () => {
  const first = [1];
  const next = [2];
  const moves = chartMotion(false);
  assert.deepEqual([moves(first), moves(first), moves(next)], [false, false, true]);
  const still = chartMotion(true);
  assert.deepEqual([still(first), still(next)], [false, false]);
});

test("data entrances stay out of print and reduced motion, and leave no styles behind", () => {
  const css = read("app/globals.css");
  const start = css.indexOf("Data motion: figures and charts");
  const block = css.slice(start, css.indexOf("Live price tick", start));
  const media = block.indexOf("@media screen and (prefers-reduced-motion: no-preference)");
  assert.ok(start > 0 && media > 0);
  assert.doesNotMatch(block.slice(0, media), /\banimation:/);
  const animations = block.match(/animation: (?!none)[^;]+;/g);
  assert.ok(animations.length >= 8);
  for (const animation of animations) assert.match(animation, /var\(--spring\) backwards;$/);
  assert.match(block, /\[data-motion="wait"\]:not\(:focus-within\)/);
});

test("a price tick keeps the figure mounted so its digits can roll", () => {
  assert.doesNotMatch(read("components/ui/price-flash.tsx"), /\bkey=/);
});
