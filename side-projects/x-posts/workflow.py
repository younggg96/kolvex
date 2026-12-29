#!/usr/bin/env python3
"""Run public X collection in the user's Aside browser, then commit validated exports."""

import argparse
import fcntl
import importlib.metadata
import json
import os
import plistlib
import shutil
import signal
import subprocess
import sys
import time
import uuid
from contextlib import contextmanager
from datetime import date, datetime, timezone
from pathlib import Path

import sync

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[1]
LABEL = "app.kolvex.x-posts"
# The old daily-Chrome connection daemon; removed on install now that collection runs in Aside.
LEGACY_DAEMON_LABEL = "app.kolvex.x-posts.browser"
ASIDE_MODULE = ROOT.parent / "aside" / "aside-page.mjs"


def deploy_runtime():
    """Keep launchd's runtime outside macOS's protected Documents directory."""
    runtime = Path.home() / "Library" / "Application Support" / "Kolvex" / "x-worker"
    destination = runtime / "side-projects" / "x-posts"
    if ROOT == destination:
        return destination
    runtime.mkdir(parents=True, exist_ok=True, mode=0o700)
    runtime.chmod(0o700)
    destination.mkdir(parents=True, exist_ok=True)
    with workflow_lock(destination):
        files = (
            "workflow.py",
            "sync.py",
            "browser.mjs",
            "collect-in-cua.mjs",
            "extract-posts.js",
            "run.sh",
            "package.json",
            "COLLECTOR.md",
            "README.md",
        )
        for name in files:
            shutil.copy2(ROOT / name, destination / name)
        # browser.mjs imports ../aside/aside-page.mjs; keep the same layout in the runtime.
        (destination.parent / "aside").mkdir(exist_ok=True)
        shutil.copy2(ASIDE_MODULE, destination.parent / "aside" / ASIDE_MODULE.name)
        # Seed public data once. Never copy the browser profile or its credentials.
        if not (destination / "sources.json").exists():
            shutil.copy2(ROOT / "sources.json", destination / "sources.json")
            if (ROOT / "data").exists():
                shutil.copytree(ROOT / "data", destination / "data", dirs_exist_ok=True)
            (destination / "state").mkdir(exist_ok=True)
            for path in (ROOT / "state").glob("*.json"):
                shutil.copy2(path, destination / "state" / path.name)
        backend = runtime / "kolvex-backend-py"
        backend_files = (
            "app/services/x_content.py",
            "app/services/llm_usage.py",
            "app/services/x_post_analysis.py",
            "app/services/x_post_media.py",
            "app/services/x_daily_sentiment.py",
            "app/schemas/x_sentiment.py",
            "app/schemas/xhs_sentiment.py",
            "app/schemas/person_updates.py",
        )
        for name in backend_files:
            target = backend / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(sync.BACKEND / name, target)
        from dotenv import dotenv_values

        values = dotenv_values(sync.BACKEND / ".env")
        credentials = {
            key: os.environ.get(key) or values.get(key)
            for key in ("SUPABASE_URL", "SUPABASE_SERVICE_KEY", "DEEPSEEK_API_KEY")
        }
        if not (credentials["SUPABASE_URL"] and credentials["SUPABASE_SERVICE_KEY"]):
            raise RuntimeError("Backend Supabase configuration is required before installation.")
        if not credentials["DEEPSEEK_API_KEY"]:
            print("未配置 DEEPSEEK_API_KEY：帖子照常入库，逐帖分析留在队列中待后续处理。")
        credentials = {key: value for key, value in credentials.items() if value}
        env_path = backend / ".env"
        env_path.touch(mode=0o600, exist_ok=True)
        env_path.chmod(0o600)
        env_path.write_text(
            "".join(f"{key}={json.dumps(value)}\n" for key, value in credentials.items())
        )
        python = backend / "venv" / "bin" / "python"
        if not python.exists():
            subprocess.run(
                [os.path.realpath(sys.executable), "-m", "venv", str(backend / "venv")], check=True
            )
        dependencies = [
            f"{package}=={importlib.metadata.version(package)}"
            for package in ("supabase", "python-dotenv", "httpx", "pydantic", "pydantic-core")
        ]
        subprocess.run(
            [str(python), "-m", "pip", "install", "--disable-pip-version-check", *dependencies],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        # Playwright is no longer needed at runtime: the browser is Aside.
        shutil.rmtree(destination / "node_modules", ignore_errors=True)
        (destination / "package-lock.json").unlink(missing_ok=True)
        (destination / ".runtime-ready").touch(mode=0o600)
        return destination


DEFAULT_INTERVAL_MINUTES = 120
SENTIMENT_LABEL = f"{LABEL}-sentiment"
SENTIMENT_RECENT_DAYS = 7  # The days listed on the admin page (XSentimentStatus.tsx).
def load_agent(path, config, target):
    """Write a LaunchAgent and (re)load it."""
    label = config["Label"]
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_bytes(plistlib.dumps(config))
    temporary.chmod(0o600)
    temporary.replace(path)
    subprocess.run(
        ["launchctl", "bootout", f"{target}/{label}"],
        check=False,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    # bootout returns before a slow-exiting job is gone; bootstrapping then fails with error 5.
    for _ in range(40):
        loaded = subprocess.run(
            ["launchctl", "print", f"{target}/{label}"],
            check=False,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if loaded.returncode != 0:
            break
        time.sleep(0.25)
    # A label left disabled (e.g. by an earlier `launchctl disable`) also fails with error 5.
    subprocess.run(["launchctl", "enable", f"{target}/{label}"], check=True)
    subprocess.run(["launchctl", "bootstrap", target, str(path)], check=True)


def schedule(action, interval_minutes=DEFAULT_INTERVAL_MINUTES):
    if sys.platform != "darwin":
        raise RuntimeError("The built-in scheduler requires macOS launchd.")
    agents = Path.home() / "Library" / "LaunchAgents"
    path = agents / f"{LABEL}.plist"
    legacy_path = agents / f"{LEGACY_DAEMON_LABEL}.plist"
    sentiment_path = agents / f"{SENTIMENT_LABEL}.plist"
    target = f"gui/{os.getuid()}"
    if action == "schedule-status":
        return subprocess.call(["launchctl", "print", f"{target}/{LABEL}"])
    if action in ("pause", "uninstall"):
        for label, agent in (
            (LABEL, path),
            (SENTIMENT_LABEL, sentiment_path),
            (LEGACY_DAEMON_LABEL, legacy_path),
        ):
            subprocess.run(["launchctl", "bootout", f"{target}/{label}"], check=False)
            if action == "uninstall":
                agent.unlink(missing_ok=True)
        print("已停用本地 X 定时采集。")
        return 0
    runtime_root = deploy_runtime()
    log_dir = runtime_root / "state"
    log_dir.mkdir(parents=True, exist_ok=True)
    # Collection now runs in Aside: stop and remove the old daily-Chrome connection daemon.
    subprocess.run(
        ["launchctl", "bootout", f"{target}/{LEGACY_DAEMON_LABEL}"],
        check=False,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    legacy_path.unlink(missing_ok=True)
    (runtime_root / "state" / "browser.json").unlink(missing_ok=True)
    environment = {
        "PATH": os.environ.get("PATH", "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"),
        "NODE_BIN": node_binary(),
    }
    script = ["/bin/bash", str(runtime_root / "run.sh")]
    shared = {
        "WorkingDirectory": str(runtime_root.parents[1]),
        "RunAtLoad": False,
        "ProcessType": "Background",
        "EnvironmentVariables": environment,
    }
    # No schedule: the reporter starts it when an admin asks for the missing digests.
    load_agent(
        sentiment_path,
        {
            **shared,
            "Label": SENTIMENT_LABEL,
            "ProgramArguments": [*script, "sentiment", "--recent", str(SENTIMENT_RECENT_DAYS)],
            "StandardOutPath": str(log_dir / "sentiment.log"),
            "StandardErrorPath": str(log_dir / "sentiment-error.log"),
        },
        target,
    )
    load_agent(
        path,
        {
            **shared,
            "Label": LABEL,
            "ProgramArguments": [*script, "run"],
            "StartInterval": interval_minutes * 60,
            "StandardOutPath": str(log_dir / "scheduler.log"),
            "StandardErrorPath": str(log_dir / "scheduler-error.log"),
        },
        target,
    )
    print(f"已启用本地 X 定时采集（Aside 浏览器），每 {interval_minutes} 分钟执行一次。")
    return 0


def node_binary():
    binary = os.environ.get("NODE_BIN") or shutil.which("node")
    if not binary:
        raise RuntimeError("Node.js is required. Put node on PATH or set NODE_BIN.")
    return binary


@contextmanager
def workflow_lock(root):
    (root / "state").mkdir(parents=True, exist_ok=True)
    with (root / "state" / ".workflow.lock").open("a") as file:
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def collect(directory, timeout, root=ROOT):
    """Launch the deterministic Aside browser collector without a model."""
    command = [node_binary(), str(root / "browser.mjs"), "collect", str(directory)]
    log_path = directory / "browser.log"
    with log_path.open("w") as log:
        os.chmod(log_path, 0o600)
        process = subprocess.Popen(
            command,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=log,
            text=True,
            start_new_session=True,
        )
        try:
            process.wait(timeout=timeout)
            return process.returncode
        except (subprocess.TimeoutExpired, KeyboardInterrupt) as error:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
            if isinstance(error, KeyboardInterrupt):
                raise
            return 124


def source_results(directory, plan):
    results = []
    for source in plan["sources"]:
        handle = source["username"]
        summary = sync.read_json(directory / f"{handle}-summary.json")
        if not summary:
            summary = {"handle": handle, "complete": False, "reason": "collection_interrupted"}
        results.append(summary)
    return results


DEFAULT_TIMEOUT_SECONDS = 5400  # 90 min; a 2-hour schedule leaves room before the next run.


def run_once(timeout=DEFAULT_TIMEOUT_SECONDS, root=ROOT):
    node_binary()
    with workflow_lock(root):
        incoming = root / "data" / "incoming"
        incoming.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        directory = incoming / f"workflow-{stamp}-{uuid.uuid4().hex[:8]}"
        directory.mkdir()
        result = {"directory": str(directory), "started_at": sync.now(), "status": "preparing"}
        status_path = root / "state" / "workflow.json"
        sync.atomic_json(status_path, result)
        interrupted = False
        inserted = 0
        try:
            service = sync.XContentService(sync.database())
            with sync.locked(root):
                # Recover exports saved before a previous process reached finish.
                for old_plan in sorted(incoming.glob("*/plan.json")):
                    try:
                        recovery = sync.finish_run(root, old_plan.parent, service)
                    except ValueError:
                        # One unreadable old directory must not block every future run.
                        # It stays on disk and is retried next time; only its name is recorded.
                        result.setdefault("recovery_errors", []).append(old_plan.parent.name)
                        continue
                    inserted += sum(file["inserted"] for file in recovery["files"])
                plan = sync.prepare(root, service)
                inserted += plan["retried"]
                sync.atomic_json(directory / "plan.json", plan)
            result["status"] = "collecting"
            sync.atomic_json(status_path, result)
            try:
                result["collector_exit_code"] = collect(directory, timeout, root)
            except KeyboardInterrupt:
                interrupted = True
                result["collector_exit_code"] = 130
            except OSError:
                result["collector_exit_code"] = 127
            # A failed collector may still have produced valid complete exports.
            with sync.locked(root):
                committed = sync.finish_run(root, directory, service)
            inserted += sum(file["inserted"] for file in committed["files"])
            result.update(inserted=inserted, files=committed["files"])
            try:
                result["profiles"] = sync.fill_profiles(directory, service)
            except Exception as error:
                result["profiles"] = {"error": type(error).__name__}
            # Runs even without new posts so earlier queued analysis/media get retried.
            result.update(sync.post_process(root, service))
            result["sources"] = source_results(directory, plan)
            result["status"] = (
                "complete"
                if (
                    result["collector_exit_code"] == 0
                    and all(source["complete"] for source in result["sources"])
                )
                else "partial"
            )
        except Exception as error:
            # Provider errors may contain credentials. Persist only the error class.
            result.update(status="failed", error=type(error).__name__, inserted=inserted)
        result["finished_at"] = sync.now()
        sync.atomic_json(directory / "workflow-result.json", result)
        sync.atomic_json(status_path, result)
        if interrupted:
            raise KeyboardInterrupt
        return result


REPORTER_LABEL = "app.kolvex.automation-reporter"
REPORT_EVERY_SECONDS = 60


def progress_line(result):
    """One terminal line per update; stdout stays reserved for the final JSON."""
    analysis = result.get("analysis") or {}
    if result["status"] == "analyzing":
        return (
            f"分析帖子：待分析 {result.get('queued_for_analysis', '…')}，"
            f"已分析 {analysis.get('analyzed', 0)}"
        )
    done = len(result.get("written") or []) + len(result.get("skipped") or {})
    return (
        f"生成日报：{done}/{result.get('todo', '…')} 天"
        f"（已写入 {len(result.get('written') or [])}，跳过 {len(result.get('skipped') or {})}）"
    )


def recent_start(days):
    """First of the last `days` finished Pacific days."""
    from app.services.x_daily_sentiment import settled_days

    return settled_days(datetime.now(timezone.utc), days)[-1]


def backfill_with_log(service, start, end, overwrite, root=ROOT):
    """Run a sentiment backfill and keep a run record the automation reporter picks up.

    The record lives next to collection runs (data/incoming/sentiment-*/workflow-result.json)
    and is rewritten on every step, so the admin panel shows a backfill while it runs.
    """
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    path = root / "data" / "incoming" / f"sentiment-{stamp}-{uuid.uuid4().hex[:8]}"
    path = path / "workflow-result.json"
    record = {"kind": "sentiment", "started_at": sync.now(), "status": "analyzing"}
    last_kick = 0.0

    def save(fields, final=False):
        nonlocal last_kick
        record.update(fields)
        try:
            sync.atomic_json(path, record)
        except OSError:
            pass  # The log is best effort; the backfill itself must not fail on it.
        if not final:
            print(progress_line(record), file=sys.stderr, flush=True)
        # Ask the reporter for an early snapshot instead of waiting up to 5 minutes.
        if final or time.monotonic() - last_kick >= REPORT_EVERY_SECONDS:
            last_kick = time.monotonic()
            subprocess.run(
                ["/bin/launchctl", "kickstart", f"gui/{os.getuid()}/{REPORTER_LABEL}"],
                capture_output=True,
                check=False,
            )

    save({})
    try:
        result = sync.backfill_sentiment(service, start, end, overwrite, progress=save)
    except KeyboardInterrupt:
        save({"status": "interrupted", "finished_at": sync.now()}, final=True)
        raise
    except ValueError:
        # A rejected date range never started; keep it out of the run history.
        shutil.rmtree(path.parent, ignore_errors=True)
        raise
    except Exception as error:
        # Provider errors may contain credentials. Persist only the error class.
        save({"status": "failed", "error": type(error).__name__, "finished_at": sync.now()}, True)
        raise
    failed = result.get("error") or (result.get("analysis") or {}).get("error")
    status = "partial" if failed or result.get("skipped") else "complete"
    save({**result, "status": status, "finished_at": sync.now()}, final=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("run", "watch"):
        command = commands.add_parser(name)
        command.add_argument(
            "--timeout",
            type=int,
            default=DEFAULT_TIMEOUT_SECONDS,
            help="Collector timeout in seconds",
        )
    commands.choices["watch"].add_argument("--hours", type=float, default=0.5)
    commands.add_parser("status")
    for name in ("install", "pause", "uninstall", "schedule-status", "login"):
        commands.add_parser(name)
    commands.choices["install"].add_argument(
        "--interval-minutes",
        type=int,
        default=DEFAULT_INTERVAL_MINUTES,
        help="Minutes between scheduled runs (minimum 30)",
    )
    add = commands.add_parser("add")
    add.add_argument("profiles", nargs="+")
    sentiment = commands.add_parser(
        "sentiment", help="Build daily sentiment for past days from posts already imported"
    )
    days = sentiment.add_mutually_exclusive_group(required=True)
    days.add_argument("--from", dest="start", type=date.fromisoformat)
    days.add_argument("--recent", type=int, help="The last N finished days instead of --from")
    sentiment.add_argument(
        "--to", dest="end", type=date.fromisoformat, help="Last day (default: newest finished day)"
    )
    sentiment.add_argument(
        "--overwrite", action="store_true", help="Rebuild days that already have a digest"
    )
    args = parser.parse_args()
    if args.command == "sentiment":
        if args.recent is not None:
            if args.recent < 1 or args.end:
                parser.error("--recent takes a positive number of days and no --to")
            args.start = recent_start(args.recent)
        # Same locks as a scheduled run, so the two never analyse the same queue at once.
        try:
            with workflow_lock(ROOT), sync.locked(ROOT):
                service = sync.XContentService(sync.database())
                result = backfill_with_log(service, args.start, args.end, args.overwrite)
        except BlockingIOError:
            print(json.dumps({"status": "busy"}))
            return 1
        except (ValueError, RuntimeError) as error:
            print(json.dumps({"error": str(error)}, ensure_ascii=False))
            return 1
        print(json.dumps(result, ensure_ascii=False, indent=2), flush=True)
        return 0 if not result.get("error") else 1
    if args.command == "install":
        if args.interval_minutes < 30:
            parser.error("Interval must be at least 30 minutes to stay gentle on X")
        return schedule("install", args.interval_minutes)
    if args.command in ("pause", "uninstall", "schedule-status"):
        return schedule(args.command)
    if args.command == "login":
        with workflow_lock(ROOT):
            code = subprocess.call(
                [node_binary(), str(ROOT / "browser.mjs"), "login"]
            )
        if code:
            sync.atomic_json(
                ROOT / "state" / "workflow.json",
                {
                    "status": "login_required",
                    "reason": "login_incomplete",
                    "finished_at": sync.now(),
                },
            )
            return code
        agent = Path.home() / "Library" / "LaunchAgents" / f"{LABEL}.plist"
        if agent.exists():
            # Keep the interval the user chose at install time.
            seconds = plistlib.loads(agent.read_bytes()).get("StartInterval")
            schedule("install", seconds // 60 if seconds else DEFAULT_INTERVAL_MINUTES)
        result = run_once()
        print(json.dumps(result, ensure_ascii=False), flush=True)
        return 0 if result["status"] == "complete" else 1
    if args.command == "status":
        print(
            json.dumps(
                sync.read_json(ROOT / "state" / "workflow.json", {"status": "never_run"}),
                ensure_ascii=False,
            )
        )
        return 0
    if args.command == "add":
        with sync.locked(ROOT):
            print(json.dumps(sync.add_sources(ROOT, args.profiles), ensure_ascii=False))
        return 0
    if args.timeout <= 0 or (args.command == "watch" and args.hours <= 0):
        parser.error("Timeout and interval must be positive")
    while True:
        started = time.monotonic()
        try:
            result = run_once(args.timeout)
        except BlockingIOError:
            result = {"status": "busy"}
        except RuntimeError as error:
            print(str(error))
            return 1
        print(json.dumps(result, ensure_ascii=False), flush=True)
        if args.command == "run":
            return 0 if result["status"] == "complete" else 1
        time.sleep(max(0, args.hours * 3600 - (time.monotonic() - started)))


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        raise SystemExit(130)
