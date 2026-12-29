// Drive the user's Aside browser from Node, with a small Playwright-like Page/Locator API.
//
// One `aside mcp` process is one persistent Aside REPL session: tabs and variables survive
// between calls, so a collector can take many short steps (each Aside call is limited to 120 s).
// Every Page/Locator method below becomes one REPL call that runs the same Playwright call
// inside Aside and sends back its JSON result. Functions passed to evaluate() are sent as
// source text, so they must be self-contained (use their arguments, not outer variables).
//
// No model is involved: only Aside's `repl` tool is called, never `exec`.
// Tabs opened here are closed by close(); the user's own tabs are never touched.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

const MARK = "@@KOLVEX_ASIDE@@";
const CALL_TIMEOUT_MS = 130000; // Aside stops a REPL call after 120 s.
const START_TIMEOUT_MS = 30000;

// Shared by the X, Xiaohongshu and Fear & Greed collectors: which Aside browser profile to use.
export const configPath = join(homedir(), "Library", "Application Support", "Kolvex", "aside.json");

export function readConfig(path = configPath, env = process.env) {
  let file = {};
  try {
    file = JSON.parse(readFileSync(path, "utf8")) || {};
  } catch {
    file = {};
  }
  const profile = env.KOLVEX_ASIDE_PROFILE || file.profile || null;
  const candidates = [env.KOLVEX_ASIDE_BIN, file.bin, join(homedir(), ".local", "bin", "aside"), "/opt/homebrew/bin/aside", "/usr/local/bin/aside"];
  const bin = candidates.find(candidate => candidate && existsSync(candidate)) || "aside";
  return { profile: typeof profile === "string" && profile ? profile : null, bin };
}

/**
 * Arguments for /usr/bin/open that bring up the configured profile in the background.
 * After an update Aside restarts with only its last-used profile, and a plain `open -a Aside`
 * never opens another one. `-n` makes macOS deliver the arguments; the running Aside then opens
 * the profile itself, so no second browser stays behind.
 */
export function wakeArguments(profile, accountsPath = join(homedir(), ".aside", "accounts.json")) {
  const plain = ["-g", "-a", "Aside"];
  if (!profile) return plain;
  try {
    const path = JSON.parse(readFileSync(accountsPath, "utf8")).profileAccountBindings[profile].profilePath;
    // Aside creates a new profile for an unknown directory, so only name one that exists.
    if (!existsSync(path)) return plain;
    return ["-g", "-n", "-a", "Aside", "--args", `--profile-directory=${basename(path)}`];
  } catch {
    return plain;
  }
}

/** Thrown when Aside cannot be reached: app not running, CLI missing or signed out. */
export class AsideUnavailable extends Error {
  constructor(message) {
    super(message);
    this.name = "AsideUnavailable";
  }
}

/** JavaScript source for a value, so it can be rebuilt inside the Aside REPL. */
export function literal(value) {
  if (value === undefined) return "undefined";
  if (value === null || typeof value === "number" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (value instanceof RegExp) return `new RegExp(${JSON.stringify(value.source)}, ${JSON.stringify(value.flags)})`;
  if (value instanceof AsideLocator) return value.expression;
  if (typeof value === "function") return `(${value.toString()})`;
  if (Array.isArray(value)) return `[${value.map(literal).join(", ")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined);
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}: ${literal(item)}`).join(", ")}}`;
  }
  throw new TypeError(`Cannot send ${typeof value} to Aside`);
}

const args = (...values) => {
  while (values.length && values[values.length - 1] === undefined) values.pop();
  return values.map(literal).join(", ");
};

/** Last marked line of a REPL call's printed output, parsed. */
export function parseReply(text) {
  const lines = String(text ?? "").split("\n");
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const at = lines[index].indexOf(MARK);
    if (at >= 0) return JSON.parse(lines[index].slice(at + MARK.length));
  }
  return null;
}

/** REPL source that runs `expression` against page `id` and prints one marked JSON line. */
export function remoteCall(id, expression) {
  return `await (async () => {
  const P = (globalThis.__kolvexPages || {})[${JSON.stringify(id)}];
  const send = value => console.log(${JSON.stringify(MARK)} + JSON.stringify(value));
  const where = () => { try { return P ? P.url() : null; } catch { return null; } };
  try {
    if (!P) throw Object.assign(new Error("Target page has been closed"), { name: "TargetClosedError" });
    const value = await (${expression});
    send({ ok: true, value: value === undefined ? null : value, url: where() });
  } catch (error) {
    send({ ok: false, name: (error && error.name) || "Error", message: String((error && error.message) || error).slice(0, 800), url: where() });
  }
})();`;
}

/** Rebuild an error from Aside. Its timeouts arrive as plain Error, so name them like Playwright. */
export function remoteError(reply) {
  const error = new Error(reply.message || "Aside step failed");
  const timedOut = /\btimed out after\b|\bTimeout \d+ms exceeded\b/i.test(error.message);
  error.name = timedOut ? "TimeoutError" : reply.name || "Error";
  return error;
}

/** Minimal MCP client for `aside mcp` over stdio (newline-delimited JSON-RPC). */
class McpClient {
  constructor(child) {
    this.child = child;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = "";
    this.stderr = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", chunk => this.receive(chunk));
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", chunk => { this.stderr = (this.stderr + chunk).slice(-2000); });
    child.on("exit", () => this.failAll(new AsideUnavailable("Aside MCP process exited")));
    child.on("error", error => this.failAll(new AsideUnavailable(`Cannot start Aside CLI (${error.code || error.message})`)));
  }

  receive(chunk) {
    this.buffer += chunk;
    let end;
    while ((end = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, end).trim();
      this.buffer = this.buffer.slice(end + 1);
      if (!line) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      const waiter = message.id !== undefined && this.pending.get(message.id);
      if (!waiter) continue;
      this.pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new AsideUnavailable(`Aside MCP error: ${message.error.message || "unknown"}`));
      else waiter.resolve(message.result);
    }
  }

  failAll(error) {
    for (const waiter of this.pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    this.pending.clear();
    this.closed = true;
  }

  request(method, params, timeout = CALL_TIMEOUT_MS) {
    if (this.closed) return Promise.reject(new AsideUnavailable("Aside MCP process is not running"));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Object.assign(new Error(`Aside call timed out (${method})`), { name: "TimeoutError" }));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  notify(method, params) {
    if (!this.closed) this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }
}

export class AsideLocator {
  constructor(page, expression) {
    this.page = page;
    this.expression = expression;
  }

  chain(suffix) {
    return new AsideLocator(this.page, `${this.expression}${suffix}`);
  }

  locator(selector, options) { return this.chain(`.locator(${args(selector, options)})`); }
  first() { return this.chain(".first()"); }
  last() { return this.chain(".last()"); }
  nth(index) { return this.chain(`.nth(${args(index)})`); }
  filter(options) { return this.chain(`.filter(${args(options)})`); }
  getByRole(role, options) { return this.chain(`.getByRole(${args(role, options)})`); }
  getByTestId(id) { return this.chain(`.getByTestId(${args(id)})`); }
  getByText(text, options) { return this.chain(`.getByText(${args(text, options)})`); }

  run(call) { return this.page.run(`${this.expression}.${call}`); }
  waitFor(options) { return this.run(`waitFor(${args(options)})`); }
  count() { return this.run("count()"); }
  isVisible() { return this.run("isVisible()"); }
  click(options) { return this.run(`click(${args(options)})`); }
  hover(options) { return this.run(`hover(${args(options)})`); }
  dispatchEvent(type, init) { return this.run(`dispatchEvent(${args(type, init)})`); }
  innerText(options) { return this.run(`innerText(${args(options)})`); }
  textContent(options) { return this.run(`textContent(${args(options)})`); }
  getAttribute(name, options) { return this.run(`getAttribute(${args(name, options)})`); }
  evaluate(fn, arg) { return this.run(`evaluate(${args(fn, arg)})`); }
  evaluateAll(fn, arg) { return this.run(`evaluateAll(${args(fn, arg)})`); }
}

export class AsidePage {
  constructor(session, id, url) {
    this.session = session;
    this.id = id;
    this.currentUrl = url || "about:blank";
    this.closed = false;
    this.keyboard = { press: key => this.run(`P.keyboard.press(${args(key)})`) };
    this.mouse = {
      move: (x, y) => this.run(`P.mouse.move(${args(x, y)})`),
      wheel: (x, y) => this.run(`P.mouse.wheel(${args(x, y)})`),
    };
  }

  async run(expression) {
    const reply = await this.session.call(remoteCall(this.id, expression));
    if (reply.url) this.currentUrl = reply.url;
    if (!reply.ok) throw remoteError(reply);
    return reply.value;
  }

  // Aside applies its own timeouts; these keep Playwright call sites working.
  setDefaultTimeout() {}
  setDefaultNavigationTimeout() {}

  /** Synchronous like Playwright: the URL seen after the latest call. */
  url() { return this.currentUrl; }

  locator(selector, options) { return new AsideLocator(this, `P.locator(${args(selector, options)})`); }
  getByRole(role, options) { return new AsideLocator(this, `P.getByRole(${args(role, options)})`); }
  getByTestId(id) { return new AsideLocator(this, `P.getByTestId(${args(id)})`); }

  async goto(url, options) {
    await this.run(`P.goto(${args(url, options)})`);
    return null;
  }
  title() { return this.run("P.title()"); }
  evaluate(fn, arg) { return this.run(`P.evaluate(${args(fn, arg)})`); }
  waitForFunction(fn, arg, options) { return this.run(`P.waitForFunction(${args(fn, arg, options)}).then(() => null)`); }
  waitForTimeout(ms) { return this.run(`sleep(${args(ms)})`); }

  async close() {
    if (this.closed) return;
    this.closed = true;
    await this.session.closePage(this);
  }
}

export class AsideSession {
  constructor(client, child) {
    this.client = client;
    this.child = child;
    this.pages = new Set();
    this.counter = 0;
  }

  /** Start `aside mcp` and check that Aside answers. Throws AsideUnavailable otherwise. */
  static async open({ profile, bin, spawnImpl = spawn } = readConfig()) {
    let child;
    try {
      child = spawnImpl(bin, ["mcp", ...(profile ? ["--profile", profile] : [])], {
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (error) {
      throw new AsideUnavailable(`Cannot start Aside CLI (${error.code || error.message})`);
    }
    const client = new McpClient(child);
    const session = new AsideSession(client, child);
    try {
      await client.request("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "kolvex-collector", version: "1" },
      }, START_TIMEOUT_MS);
      client.notify("notifications/initialized", {});
      const ready = await session.call(`console.log(${JSON.stringify(MARK)} + JSON.stringify({ ok: typeof openTab === "function" }));`, START_TIMEOUT_MS);
      if (!ready.ok) throw new AsideUnavailable("Aside REPL is not ready");
    } catch (error) {
      session.kill();
      if (error instanceof AsideUnavailable) throw error;
      throw new AsideUnavailable(`Aside did not answer (${error.name}: ${error.message})`);
    }
    return session;
  }

  /** Run REPL source; returns the parsed marked line. */
  async call(code, timeout = CALL_TIMEOUT_MS) {
    const result = await this.client.request("tools/call", {
      name: "repl",
      arguments: { title: "Kolvex data collection", code },
    }, timeout);
    const text = (result?.content || []).filter(item => item.type === "text").map(item => item.text).join("\n");
    const reply = parseReply(text);
    if (reply) return reply;
    const detail = text.split("\n").filter(line => !line.startsWith("[system]")).slice(-3).join(" ").slice(0, 300);
    throw Object.assign(new Error(`Aside REPL returned no result: ${detail || "empty"}`), { name: result?.isError ? "AsideError" : "Error" });
  }

  /** Open a new tab in Aside. */
  async newPage(url = "about:blank") {
    const id = `p${Date.now().toString(36)}${(this.counter++).toString(36)}`;
    const reply = await this.call(`await (async () => {
  const send = value => console.log(${JSON.stringify(MARK)} + JSON.stringify(value));
  try {
    globalThis.__kolvexPages = globalThis.__kolvexPages || {};
    const tab = await openTab(${JSON.stringify(url)});
    globalThis.__kolvexPages[${JSON.stringify(id)}] = tab;
    send({ ok: true, url: tab.url() });
  } catch (error) {
    send({ ok: false, name: (error && error.name) || "Error", message: String((error && error.message) || error).slice(0, 800) });
  }
})();`);
    if (!reply.ok) throw remoteError(reply);
    const page = new AsidePage(this, id, reply.url);
    this.pages.add(page);
    return page;
  }

  async closePage(page) {
    this.pages.delete(page);
    await this.call(`await (async () => {
  const pages = globalThis.__kolvexPages || {};
  const tab = pages[${JSON.stringify(page.id)}];
  delete pages[${JSON.stringify(page.id)}];
  try { if (tab) await closeTab(tab); } catch {}
  console.log(${JSON.stringify(MARK)} + JSON.stringify({ ok: true }));
})();`, 30000).catch(() => {});
  }

  /** Close the tabs this session opened, then stop the MCP process. */
  async close() {
    for (const page of [...this.pages]) await page.close().catch(() => {});
    this.kill();
  }

  kill() {
    if (this.child.exitCode === null && !this.child.killed) {
      this.child.stdin.end();
      setTimeout(() => this.child.kill("SIGTERM"), 500).unref();
    }
  }
}
