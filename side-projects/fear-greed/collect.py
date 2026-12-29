#!/usr/bin/env python3
"""Local Aside collector for Kolvex's CNN Fear & Greed Index and weekly AAII sentiment survey.

Opens https://www.cnn.com/markets/fear-and-greed in the user's Aside browser (``aside repl``),
reads the chart JSON the page itself loads (``production.dataviz.cnn.io/index/fearandgreed/graphdata``)
and posts it unchanged to the Kolvex backend, which validates it and upserts one row per day.
CNN refuses plain HTTP clients, so the request has to come from the page. No model is used.

The AAII survey (https://www.aaii.com/sentimentsurvey/sent_results) is weekly, so its table is
read at most every 12 hours; a failure there never stops the CNN sync, and the reverse.

Run once (``./start.sh``) or let ``./install_worker.sh`` schedule it with launchd.
Exits non-zero when nothing was captured or the backend rejected the data, so the
launchd log shows every failure; nothing is written on failure.

Configuration comes from the environment or ``.env.worker`` next to this file:
KOLVEX_API_URL (backend origin, without /api/v1) and KOLVEX_WORKER_TOKEN (same value
as the backend's FEAR_GREED_WORKER_TOKEN). The Aside browser profile comes from
KOLVEX_ASIDE_PROFILE or ``~/Library/Application Support/Kolvex/aside.json`` (shared with
the X and Xiaohongshu collectors); the CLI from KOLVEX_ASIDE_BIN or ``~/.local/bin/aside``.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

PAGE_URL = 'https://www.cnn.com/markets/fear-and-greed'
DATA_MARKER = 'production.dataviz.cnn.io/index/fearandgreed/graphdata'
ROOT = Path(__file__).parent
PAGE_TIMEOUT_SECONDS = 60
ASIDE_CONFIG = Path.home() / 'Library' / 'Application Support' / 'Kolvex' / 'aside.json'
MARK = '@@KOLVEX_FEAR_GREED@@'
AAII_URL = 'https://www.aaii.com/sentimentsurvey/sent_results?adv=yes'
AAII_STAMP = ROOT / '.aaii-synced'
AAII_EVERY_SECONDS = 12 * 3600
# Reads the survey table as printed (date, bullish, neutral, bearish); the backend parses it.
AAII_SCRIPT = """
const aaiiTab = await openTab(%(page)s);
try {
  let aaiiRows = [];
  for (let tick = 0; tick < %(wait)d && !aaiiRows.length; tick += 1) {
    aaiiRows = await aaiiTab.evaluate(() => [...document.querySelectorAll('main.sentimentsurvey tr')]
      .map(row => [...row.cells].map(cell => cell.textContent.trim()))
      .filter(cells => cells.length === 4 && cells[1].endsWith('%%')));
    if (!aaiiRows.length) await sleep(1000);
  }
  console.log(%(mark)s + JSON.stringify({ ok: aaiiRows.length > 0, rows: aaiiRows }));
} finally {
  await closeTab(aaiiTab);
}
"""
# Runs inside Aside's REPL (one call, 120 s limit). Waits for the page to request the chart
# data, then fetches that same URL from the page so the response body can be read.
CAPTURE_SCRIPT = """
const fearGreedTab = await openTab(%(page)s);
try {
  let fearGreedUrl = null;
  for (let tick = 0; tick < %(wait)d && !fearGreedUrl; tick += 1) {
    await sleep(1000);
    fearGreedUrl = await fearGreedTab.evaluate(marker => (performance.getEntriesByType('resource')
      .map(entry => entry.name).find(name => name.includes(marker)) || null), %(marker)s);
  }
  if (!fearGreedUrl) {
    console.log(%(mark)s + JSON.stringify({ ok: false, error: 'no_data_request' }));
  } else {
    const fearGreedReply = await fearGreedTab.evaluate(async url => {
      const response = await fetch(url, { credentials: 'omit' });
      return { status: response.status, body: await response.text() };
    }, fearGreedUrl);
    console.log(%(mark)s + JSON.stringify({ ok: true, status: fearGreedReply.status, body: fearGreedReply.body }));
  }
} finally {
  await closeTab(fearGreedTab);
}
"""


def log(message):
    print(time.strftime('%Y-%m-%d %H:%M:%S'), message, file=sys.stderr, flush=True)


def load_config(require_backend=True):
    values = {}
    env_file = ROOT / '.env.worker'
    if env_file.is_file():
        for line in env_file.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith('#') and '=' in line:
                key, value = line.split('=', 1)
                values[key.strip()] = value.strip().strip('"\'')

    def get(key, default=''):
        return os.environ.get(key, values.get(key, default))

    config = {
        'url': get('KOLVEX_API_URL').rstrip('/'),
        'token': get('KOLVEX_WORKER_TOKEN'),
    }
    if require_backend and (not config['url'] or not config['token']):
        raise SystemExit('请在 .env.worker 里填写 KOLVEX_API_URL 和 KOLVEX_WORKER_TOKEN')
    return config


def aside_settings():
    """Aside CLI path and browser profile, shared with the X and Xiaohongshu collectors."""
    try:
        shared = json.loads(ASIDE_CONFIG.read_text())
    except (OSError, ValueError):
        shared = {}
    shared = shared if isinstance(shared, dict) else {}
    profile = os.environ.get('KOLVEX_ASIDE_PROFILE') or shared.get('profile') or None
    candidates = [
        os.environ.get('KOLVEX_ASIDE_BIN'),
        shared.get('bin'),
        str(Path.home() / '.local' / 'bin' / 'aside'),
        '/opt/homebrew/bin/aside',
        '/usr/local/bin/aside',
        shutil.which('aside'),
    ]
    binary = next((item for item in candidates if item and os.path.isfile(item)), None)
    return binary, profile


def parse_capture(output):
    """The marked line printed by CAPTURE_SCRIPT, or None."""
    for line in reversed(output.splitlines()):
        at = line.find(MARK)
        if at >= 0:
            return json.loads(line[at + len(MARK):])
    return None


def run_script(script, run):
    """Run one script in Aside's REPL and return the result it printed, or raise RuntimeError."""
    binary, profile = aside_settings()
    if not binary:
        raise RuntimeError('找不到 Aside CLI（aside）。请安装 Aside 或设置 KOLVEX_ASIDE_BIN')
    command = [binary, 'repl', *(['--profile', profile] if profile else []), '--file', '-']
    try:
        done = run(command, input=script, capture_output=True, text=True, timeout=150)
    except subprocess.TimeoutExpired as error:
        raise RuntimeError('Aside 超时没有返回结果') from error
    except OSError as error:
        raise RuntimeError(f'无法启动 Aside CLI：{error}') from error
    try:
        result = parse_capture(done.stdout)
    except ValueError as error:
        raise RuntimeError('Aside 返回的数据无法解析') from error
    if result is None:
        detail = (done.stderr or done.stdout).strip().splitlines()[-1:] or ['无输出']
        raise RuntimeError(f'Aside 不可用或执行失败（退出码 {done.returncode}）：{detail[0][:200]}')
    return result


def capture(run=subprocess.run):
    """Return the chart JSON the CNN page requests, or raise RuntimeError."""
    result = run_script(CAPTURE_SCRIPT % {
        'page': json.dumps(PAGE_URL),
        'wait': PAGE_TIMEOUT_SECONDS,
        'marker': json.dumps(DATA_MARKER),
        'mark': json.dumps(MARK),
    }, run)
    if not result.get('ok'):
        raise RuntimeError('CNN 页面没有请求图表数据（可能改版或被拦截）')
    if result.get('status') != 200:
        raise RuntimeError(f"CNN 数据请求返回 HTTP {result.get('status')}")
    try:
        return json.loads(result['body'])
    except ValueError as error:
        raise RuntimeError('CNN 返回的不是 JSON') from error


def capture_aaii(run=subprocess.run):
    """Return the AAII survey table as rows of text, newest first, or raise RuntimeError."""
    result = run_script(AAII_SCRIPT % {
        'page': json.dumps(AAII_URL),
        'wait': PAGE_TIMEOUT_SECONDS,
        'mark': json.dumps(MARK),
    }, run)
    if not result.get('ok'):
        raise RuntimeError('页面没有调查数据表（可能改版或需要人工验证）')
    return result['rows']


def aaii_due(now=None):
    try:
        return (now or time.time()) - AAII_STAMP.stat().st_mtime >= AAII_EVERY_SECONDS
    except OSError:
        return True


def post(config, payload, source='cnn'):
    request = Request(
        config['url'] + f'/api/v1/fear-greed/worker/{source}',
        data=json.dumps(payload).encode(),
        method='POST',
        headers={'Content-Type': 'application/json', 'X-Worker-Token': config['token']},
    )
    try:
        with urlopen(request, timeout=30) as response:
            return json.load(response)
    except HTTPError as error:
        detail = error.read().decode(errors='replace')[:300]
        raise RuntimeError(f'后端拒绝（HTTP {error.code}）：{detail}') from error
    except URLError as error:
        raise RuntimeError(f'连不上后端：{error.reason}') from error


def sync_cnn(config, dry_run):
    payload = capture()
    if dry_run:
        current = payload.get('fear_and_greed', {})
        points = payload.get('fear_and_greed_historical', {}).get('data', [])
        log(f"抓取成功：当前 {current.get('score')}（{current.get('rating')}，"
            f"{current.get('timestamp')}），历史 {len(points)} 个点；未发送")
        return
    result = post(config, payload)
    log(f"已同步 {result['count']} 天（{result['first_date']} 至 {result['last_date']}），"
        f"最新 {result['latest_score']}")


def sync_aaii(config, dry_run):
    if not dry_run and not aaii_due():
        return
    rows = capture_aaii()
    if dry_run:
        log(f"AAII 抓取成功：{len(rows)} 周，最新 {' / '.join(rows[0])}；未发送")
        return
    result = post(config, {'rows': rows}, 'aaii')
    AAII_STAMP.touch()
    log(f"AAII 已同步 {result['count']} 周（{result['first_date']} 至 {result['last_date']}）")


def main():
    parser = argparse.ArgumentParser(description='抓取 CNN 恐慌与贪婪指数和 AAII 投资者情绪调查并同步到 Kolvex')
    parser.add_argument('--dry-run', action='store_true', help='只抓取并打印摘要，不发送到后端')
    args = parser.parse_args()
    config = load_config(require_backend=not args.dry_run)

    failed = False
    # The automation reporter reads lines starting with 已同步 / 失败 as CNN runs; AAII lines
    # carry their own prefix so the two are not mixed up.
    for sync, prefix in ((sync_cnn, ''), (sync_aaii, 'AAII ')):
        try:
            sync(config, args.dry_run)
        except RuntimeError as error:
            log(f'{prefix}失败：{error}')
            failed = True
    if failed:
        sys.exit(1)


if __name__ == '__main__':
    main()
