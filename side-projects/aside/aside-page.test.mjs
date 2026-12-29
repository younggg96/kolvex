import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import test from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import {
  AsideSession,
  AsideUnavailable,
  literal,
  parseReply,
  readConfig,
  remoteCall,
  remoteError,
  wakeArguments,
} from "./aside-page.mjs";

test("literal rebuilds values, regexes, functions and locators as source", () => {
  assert.equal(literal("a\"b"), '"a\\"b"');
  assert.equal(literal(/^最新$/i), 'new RegExp("^最新$", "i")');
  assert.equal(literal({ state: "attached", timeout: 10, skip: undefined }), '{"state": "attached", "timeout": 10}');
  assert.equal(literal(x => x + 1), "(x => x + 1)");
  assert.equal(literal([1, null]), "[1, null]");
});

test("parseReply reads the last marked line and ignores Aside's own messages", () => {
  const text = [
    "✔︎ Opened a new tab",
    '@@KOLVEX_ASIDE@@{"ok":true,"value":1}',
    '@@KOLVEX_ASIDE@@{"ok":true,"value":2,"url":"https://x.com/"}',
    "[system] last tab closed.",
  ].join("\n");
  assert.deepEqual(parseReply(text), { ok: true, value: 2, url: "https://x.com/" });
  assert.equal(parseReply("no marker"), null);
});

test("remoteCall targets one registered page and reports errors as data", () => {
  const code = remoteCall("p1", "P.url()");
  assert.match(code, /__kolvexPages \|\| \{\}\)\["p1"\]/);
  assert.match(code, /await \(P\.url\(\)\)/);
  assert.match(code, /ok: false, name:/);
});

test("Aside timeouts are named TimeoutError like Playwright", () => {
  assert.equal(remoteError({ name: "Error", message: "locator.waitFor: timed out after 1000ms waiting" }).name, "TimeoutError");
  assert.equal(remoteError({ name: "TargetClosedError", message: "closed" }).name, "TargetClosedError");
});

test("readConfig prefers the environment, then the shared config file", () => {
  const directory = mkdtempSync(join(tmpdir(), "aside-config-"));
  const path = join(directory, "aside.json");
  writeFileSync(path, JSON.stringify({ profile: "from-file" }));
  assert.equal(readConfig(path, {}).profile, "from-file");
  assert.equal(readConfig(path, { KOLVEX_ASIDE_PROFILE: "from-env" }).profile, "from-env");
  assert.equal(readConfig(join(directory, "missing.json"), {}).profile, null);
});

// A stand-in for `aside mcp`: answers initialize and runs each REPL call through `handler`.
function fakeAside(handler) {
  const calls = [];
  const spawnImpl = (bin, args) => {
    calls.push({ bin, args });
    const child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.exitCode = null;
    child.kill = () => { child.exitCode = 0; child.emit("exit", 0); };
    let buffer = "";
    child.stdin.on("data", chunk => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf("\n")) >= 0) {
        const message = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (message.id === undefined) continue;
        const result = message.method === "initialize"
          ? { protocolVersion: "2025-06-18" }
          : { content: [{ type: "text", text: handler(message.params.arguments.code) }] };
        child.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }) + "\n");
      }
    });
    child.stdin.on("finish", () => child.kill());
    return child;
  };
  return { spawnImpl, calls };
}

test("a session opens tabs, runs page calls and closes only its own tabs", async () => {
  const codes = [];
  const { spawnImpl, calls } = fakeAside(code => {
    codes.push(code);
    if (code.includes("openTab(")) return '@@KOLVEX_ASIDE@@{"ok":true,"url":"about:blank"}';
    if (code.includes("P.goto(")) return '@@KOLVEX_ASIDE@@{"ok":true,"value":null,"url":"https://x.com/home"}';
    if (code.includes(".count()")) return '@@KOLVEX_ASIDE@@{"ok":true,"value":3,"url":"https://x.com/home"}';
    if (code.includes(".waitFor(")) return '@@KOLVEX_ASIDE@@{"ok":false,"name":"Error","message":"locator.waitFor: timed out after 10ms"}';
    return '@@KOLVEX_ASIDE@@{"ok":true}';
  });
  const session = await AsideSession.open({ profile: "profile-1", bin: "aside", spawnImpl });
  assert.deepEqual(calls[0].args, ["mcp", "--profile", "profile-1"]);
  const page = await session.newPage();
  await page.goto("https://x.com/home", { waitUntil: "domcontentloaded" });
  assert.equal(page.url(), "https://x.com/home");
  assert.equal(await page.locator("article").filter({ has: page.locator("time") }).count(), 3);
  assert.ok(codes.some(code => code.includes('P.locator("article").filter({"has": P.locator("time")}).count()')));
  await assert.rejects(page.locator("#x").first().waitFor({ timeout: 10 }), { name: "TimeoutError" });
  await session.close();
  assert.ok(codes.at(-1).includes("closeTab(tab)"));
});

test("a session that never answers is reported as AsideUnavailable", async () => {
  const { spawnImpl } = fakeAside(() => "Aside is not running");
  await assert.rejects(AsideSession.open({ profile: null, bin: "aside", spawnImpl }), AsideUnavailable);
});

test("wakeArguments opens the configured profile, and only a directory that exists", () => {
  const directory = mkdtempSync(join(tmpdir(), "aside-"));
  const accounts = join(directory, "accounts.json");
  writeFileSync(accounts, JSON.stringify({
    profileAccountBindings: { live: { profilePath: directory }, gone: { profilePath: join(directory, "missing") } },
  }));
  const plain = ["-g", "-a", "Aside"];
  assert.deepEqual(wakeArguments("live", accounts), ["-g", "-n", "-a", "Aside", "--args", `--profile-directory=${basename(directory)}`]);
  assert.deepEqual(wakeArguments("gone", accounts), plain);
  assert.deepEqual(wakeArguments("unknown", accounts), plain);
  assert.deepEqual(wakeArguments(null, accounts), plain);
  assert.deepEqual(wakeArguments("live", join(directory, "none.json")), plain);
});
