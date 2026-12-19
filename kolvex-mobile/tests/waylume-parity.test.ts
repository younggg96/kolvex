import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const app = new URL("../src/components/dom/", import.meta.url);
const web = new URL(
  "../../kolvex-frontend-web-nextjs/components/",
  import.meta.url,
);
const read = (path: string, base: URL) =>
  readFileSync(new URL(path, base), "utf8");
function between(source: string, start: string, end: string) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `missing ${start}`);
  return source.slice(from, to + end.length);
}
test("the sign-in light uses the Web's engine and settings", () => {
  const engine = (source: string) =>
    between(source, "const mountWaylume = ", "return mountCfMotion;\n})();");
  const settings = (source: string) =>
    between(source, "const WAYLUME_SETTINGS = {", "\n};");
  assert.equal(
    engine(read("waylumeEngine.ts", app)),
    engine(read("backgrounds/WaylumeCanvas.tsx", web)),
  );
  assert.equal(
    settings(read("WaylumeLight.tsx", app)).replace(/\s+/g, ""),
    settings(read("auth/WaylumeBackground.tsx", web)).replace(/\s+/g, ""),
  );
});
