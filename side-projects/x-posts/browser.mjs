// Collect public X Posts in the user's Aside browser. No model drives the browser: every step is
// a fixed Playwright-style call sent to Aside's REPL (see ../aside/aside-page.mjs).
// Tabs opened here are closed at the end; the user's own tabs and Aside itself are never touched.
import { execFile } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { AsideSession, readConfig, wakeArguments } from "../aside/aside-page.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const LOGIN_WAIT_MS = 15 * 60000;
// Any of these only renders for a signed-in session; the account switcher hides on narrow windows.
export const signedIn = [
  '[data-testid="SideNav_AccountSwitcher_Button"]',
  '[data-testid="AppTabBar_Profile_Link"]',
  '[data-testid="SideNav_NewTweet_Button"]',
].join(", ");

function bridgeDisconnected(error) {
  return error?.name === "AsideUnavailable"
    && /not connected to the daemon|bridge-unreachable|no bridge for requested browser profile/i.test(error.message);
}

// Only retry startup, before opening X or writing any source results.
export async function openCollectorSession({
  open = () => AsideSession.open(readConfig()),
  wake = () => promisify(execFile)("/usr/bin/open", wakeArguments(readConfig().profile), { timeout: 5000 }),
  wait = delay,
  log = console.error,
} = {}) {
  try {
    return await open();
  } catch (error) {
    if (error.name !== "AsideUnavailable" || /ENOENT|EACCES/.test(error.message)) throw error;
    log(describeFailure(error, "collect"));
    if (bridgeDisconnected(error) && process.platform === "darwin") {
      await wake().catch(() => log("无法在后台打开 Aside。"));
    }
    log("5 秒后重试一次 Aside 连接。");
    await wait(5000);
    return open();
  }
}

// Explain a failure without printing page content, URLs with tokens, or stack traces.
export function describeFailure(error, mode) {
  const name = error?.name || "Error";
  const message = String(error?.message || "");
  if (mode === "login" && name === "TimeoutError") {
    return "15 分钟内没有检测到 X 登录。请在 Aside 浏览器里登录 X 后重新运行 login。";
  }
  if (name === "AsideUnavailable") {
    if (bridgeDisconnected(error)) return "Aside 浏览器配置与后台服务断开，请打开 aside.json 指定的浏览器配置。";
    if (/ENOENT|EACCES/.test(message)) return "无法执行 Aside CLI，请检查安装路径和权限。";
    if (/timed out/i.test(message)) return "Aside 启动连接超时。";
    return "连不上 Aside：请确认 Aside 正在运行、aside CLI 已登录（aside login），"
      + "并在 ~/Library/Application Support/Kolvex/aside.json 里设好已登录 X 的浏览器配置（profile）。";
  }
  if (/Target page, context or browser has been closed|has been closed/i.test(message)) {
    return "采集用的 Aside 标签页被关闭了。下一轮会重新打开。";
  }
  const firstLine = message.split("\n")[0].replace(/https?:\/\/\S+/g, "<url>").slice(0, 200);
  return `浏览器步骤失败（${name}: ${firstLine}）。已有文件已保留。`;
}

// Implement the collector's small tab interface using rendered DOM only.
export function browserTab(page) {
  // One in-page read: X removes timeline articles while scrolling, so reading them one by one
  // through a locator can fail with "article time:nth(N) not found".
  const signature = () => page.evaluate(() => [...document.querySelectorAll("article time")]
    .map(node => node.closest("a")?.getAttribute("href")).join("|"));
  return {
    playwright: page,
    url: async () => page.url(),
    goto: url => page.goto(url, { waitUntil: "domcontentloaded" }),
    getAXState: () => page.evaluate(() => {
      const visible = node => node.getClientRects().length > 0;
      const tabs = [...document.querySelectorAll('[role="tab"][aria-selected="true"]')]
        .filter(visible).map(node => "1 tab (selected) " + node.textContent.trim());
      const messages = [...document.querySelectorAll('h1,h2,[role="heading"],[role="alert"],button')]
        .filter(visible).map(node => "2 text " + node.textContent.trim());
      return [...tabs, ...messages].join("\n");
    }),
    async pressKey(_index, key) {
      const previous = await signature();
      await page.keyboard.press(key);
      await page.waitForFunction(before => {
        const current = [...document.querySelectorAll("article time")]
          .map(node => node.closest("a")?.getAttribute("href")).join("|");
        return current !== before;
      }, previous, { timeout: 5000 }).catch(error => {
        if (error.name !== "TimeoutError") throw error;
      });
    },
  };
}

export async function writeSummaries(directory, reason) {
  const plan = JSON.parse(await readFile(join(directory, "plan.json"), "utf8"));
  for (const source of plan.sources) {
    await writeFile(join(directory, source.username + "-summary.json"), JSON.stringify({
      handle: source.username, new_posts: 0, complete: false, reason, missing: [],
    }));
  }
}

// `session` opens tabs with newPage(); an AsideSession in production. Returns the exit code.
export async function collectRun(session, directory, { signal } = {}) {
  const plan = JSON.parse(await readFile(join(directory, "plan.json"), "utf8"));
  const page = await session.newPage();
  page.setDefaultTimeout(10000);
  page.setDefaultNavigationTimeout(45000);
  await page.goto("https://x.com/home", { waitUntil: "domcontentloaded" });
  const ready = await page.locator(signedIn).first()
    .waitFor({ state: "visible", timeout: 20000 }).then(() => true, () => false);
  await page.close().catch(() => {});
  if (!ready) {
    await writeSummaries(directory, "login_required");
    console.error("Aside 浏览器里 X 未登录：请在 Aside（aside.json 指定的浏览器配置）里登录 X。");
    return 2;
  }
  const { createXCollector } = await import(new URL("./collect-in-cua.mjs", import.meta.url).href);
  for (const source of plan.sources) {
    // Sources without a summary are reported as interrupted by the workflow.
    if (signal?.aborted) return 130;
    // A separate tab per source keeps a failed page from affecting other sources.
    const sourcePage = await session.newPage();
    sourcePage.setDefaultTimeout(10000);
    sourcePage.setDefaultNavigationTimeout(45000);
    try {
      const collector = await createXCollector(browserTab(sourcePage), root, directory);
      console.log(JSON.stringify(await collector.collect(source.username)));
    } catch (error) {
      // Logged to the run's browser.log like collector errors; URLs are dropped so no tokens are kept.
      const detail = String(error?.message || "").split("\n")[0].replace(/https?:\/\/\S+/g, "<url>").slice(0, 200);
      console.error(`${source.username}: browser_error (${error?.name || "Error"}: ${detail})`);
      await writeFile(join(directory, source.username + "-summary.json"), JSON.stringify({
        handle: source.username, new_posts: 0, complete: false, reason: "browser_error", missing: [],
      }));
    } finally {
      await sourcePage.close().catch(() => {});
    }
  }
  return 0;
}

/** Open a tab on X's login page and wait until the user has signed in inside Aside. */
async function login(session) {
  const page = await session.newPage();
  await page.goto("https://x.com/home", { waitUntil: "domcontentloaded" });
  console.log("请在 Aside 浏览器新打开的 X 标签页里登录 X。登录成功后会自动关闭该标签页并开始首轮采集。");
  const deadline = Date.now() + LOGIN_WAIT_MS;
  // Each Aside call is limited to 120 s, so wait in one-minute steps.
  for (;;) {
    const ready = await page.locator(signedIn).first()
      .waitFor({ state: "visible", timeout: 60000 }).then(() => true, error => {
        if (error.name !== "TimeoutError" || Date.now() >= deadline) throw error;
        return false;
      });
    if (ready) break;
  }
  console.log("X 登录已确认。");
  await page.close();
}

async function main() {
  const [mode, runPath] = process.argv.slice(2);
  if (!["login", "collect"].includes(mode) || (mode === "collect" && !runPath)) {
    throw new Error("Use browser.mjs login or browser.mjs collect <run-directory>");
  }
  const directory = runPath ? resolve(runPath) : null;
  let session;
  try {
    session = await (directory ? openCollectorSession() : AsideSession.open(readConfig()));
  } catch (error) {
    if (error.name !== "AsideUnavailable") throw error;
    if (directory) await writeSummaries(directory, "aside_unavailable");
    console.error(describeFailure(error, mode));
    process.exitCode = 2;
    return;
  }
  const controller = new AbortController();
  let closing = false;
  const close = async () => {
    if (!closing) {
      closing = true;
      await session.close();
    }
  };
  const terminate = () => {
    controller.abort();
    void close().finally(() => process.exit(130));
  };
  process.once("SIGTERM", terminate);
  process.once("SIGINT", terminate);
  try {
    if (mode === "login") await login(session);
    else process.exitCode = await collectRun(session, directory, { signal: controller.signal });
  } finally {
    await close();
    process.removeListener("SIGTERM", terminate);
    process.removeListener("SIGINT", terminate);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(describeFailure(error, process.argv[2]));
    process.exitCode = 1;
  });
}
