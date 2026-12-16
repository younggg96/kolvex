"""Read local content worker results, or submit an external Updates snapshot."""

import argparse
import json
import os
import plistlib
import re
import subprocess
import sys
import time
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

HOME = Path.home()
APP_SUPPORT = HOME / "Library" / "Application Support" / "Kolvex"
FEAR_LOG = Path(
    os.getenv("KOLVEX_FEAR_GREED_LOG")
    or APP_SUPPORT / "fear-greed-worker" / "logs" / "collect.log"
)
MAX_RUNS = 12
ACTIVE = {"preparing", "collecting", "analyzing", "summarizing"}
WORKFLOW_STATE = {
    "complete": "complete",
    "partial": "partial",
    "manual_exists": "skipped",
    "dry_run": "test",
    "collected": "test",
    "skipped": "skipped",
}
REASONS = {
    "before_run_hour",
    "done_today",
    "stopped_today",
    "attempts_exhausted",
    "manual_exists",
    "blocked",
    "captcha",
    "security_check",
    "login_required",
    "login_page",
    "login_wall",
    "not_signed_in",
    "login_incomplete",
    "empty",
    "browser_unavailable",
    "browser_busy",
    "daemon_not_running",
    "no_raw_output",
    "interrupted",
    "rate_limited",
    # Older Chrome-based runs; current collectors report aside_unavailable instead.
    "daily_chrome_unavailable",
    "aside_unavailable",
    "browser_error",
    "collection_interrupted",
    "limit",
    "profile_unavailable",
    "checkpoint_missing",
}
# Why a day had no X sentiment digest (app/services/x_daily_sentiment.py).
DIGEST_REASONS = {
    "analysis_pending",
    "analysis_missing",
    "no_related_posts",
    "deepseek_unavailable",
    "invalid_model_response",
    "incomplete_classification",
    "no_traceable_topics",
    "validation_failed",
}


def command(*args):
    try:
        return subprocess.run(
            args, capture_output=True, text=True, timeout=5, check=False
        )
    except (OSError, subprocess.TimeoutExpired):
        return None


def scheduler(name, disabled):
    label = f"app.kolvex.{name}"
    job = command("/bin/launchctl", "print", f"gui/{os.getuid()}/{label}")
    output = job.stdout if job and job.returncode == 0 else ""
    if f'"{label}" => disabled' in disabled:
        state = "disabled"
    elif re.search(r"^\tstate = running$", output, re.M):
        state = "running"
    elif output:
        state = "idle"
    elif job and "Could not find service" in job.stderr:
        state = "not_loaded"
    else:
        state = "unknown"

    try:
        with (HOME / "Library" / "LaunchAgents" / f"{label}.plist").open(
            "rb"
        ) as handle:
            plist = plistlib.load(handle)
    except (OSError, ValueError, plistlib.InvalidFileException):
        plist = {}
    schedule = {}
    if interval := re.search(r"^\trun interval = (\d+) seconds", output, re.M):
        schedule["interval_minutes"] = int(interval[1]) // 60
    elif plist.get("StartInterval"):
        schedule["interval_minutes"] = plist["StartInterval"] // 60
    if calendar := plist.get("StartCalendarInterval"):
        slots = [calendar] if isinstance(calendar, dict) else calendar
        schedule["times"] = [
            f"{slot['Hour']:02d}:{slot['Minute']:02d}" for slot in slots
        ]
        local_zone = os.path.realpath("/etc/localtime").partition("/zoneinfo/")[2]
        schedule["timezone"] = local_zone or datetime.now().astimezone().tzname()
    exit_code = re.search(r"^\tlast exit code = (-?\d+)", output, re.M)
    return {
        "state": state,
        "schedule": schedule,
        "exit_code": int(exit_code[1]) if exit_code else None,
    }


def read_json(path):
    try:
        result = json.loads(path.read_text(encoding="utf-8"))
        return result if isinstance(result, dict) else {}
    except (OSError, ValueError):
        return {}


def tail(path, limit=65536):
    try:
        with path.open("rb") as handle:
            size = handle.seek(0, os.SEEK_END)
            handle.seek(max(0, size - limit))
            lines = handle.read().decode("utf-8", errors="replace").splitlines()
            return lines[1:] if size > limit else lines
    except OSError:
        return []


def timestamp(value):
    try:
        parsed = datetime.fromisoformat(value)
        return parsed.isoformat() if parsed.tzinfo else None
    except (TypeError, ValueError):
        return None


def normalize_reason(value):
    code = value.partition(":")[0]
    if code in REASONS or code in DIGEST_REASONS:
        return code
    if match := re.match(r"deepseek_http_(400|401|402|403|429|5[0-9]{2})\b", value):
        return "model_http_" + match[1]
    return "error"


def sentiment_events(digest):
    """Written / to-build / skipped-by-reason counts of one X sentiment digest step."""
    events = []
    written, skipped = digest.get("written"), digest.get("skipped")
    if isinstance(written, list):
        events.append({"code": "sentiment_days_written", "count": len(written)})
    if type(digest.get("todo")) is int:
        events.append({"code": "sentiment_days_todo", "count": digest["todo"]})
    if isinstance(skipped, dict):
        reasons = Counter(
            code if code in DIGEST_REASONS else normalize_reason(str(reason))
            for reason in skipped.values()
            for code in [str(reason).partition(":")[0]]
        )
        for code, total in sorted(reasons.items()):
            events.append({"code": "skip_" + code, "count": total})
    return events


def workflow_run(job, result, state, log_time=None):
    raw = result.get("status")
    started = timestamp(result.get("started_at"))
    finished = timestamp(result.get("finished_at")) or log_time
    anchor = started or finished
    if not raw or not anchor:
        return None
    status = WORKFLOW_STATE.get(raw, "failed")
    events = []
    if result.get("kind") == "sentiment":
        events.append({"code": "sentiment_backfill"})
        events += sentiment_events(result)
        if type(result.get("days")) is int:
            events.append({"code": "sentiment_days_total", "count": result["days"]})
        if type(result.get("queued_for_analysis")) is int:
            events.append({"code": "queued_for_analysis", "count": result["queued_for_analysis"]})
    if raw in ACTIVE:
        # A persisted in-progress file can outlive a crashed worker. An idle
        # LaunchAgent can also coexist with a manual run, so keep it uncertain.
        recent = datetime.now(timezone.utc) - datetime.fromisoformat(
            anchor
        ) < timedelta(hours=2)
        if state == "running" or (state in {"idle", "unknown"} and recent):
            status = "running"
        events.append({"code": raw if status == "running" else "interrupted"})
    for key, code in (
        ("inserted", "imported"),
        ("posts", "posts_collected"),
        ("deep_reads", "deep_reads"),
        ("topics", "topics"),
        ("relevant_posts", "relevant_posts"),
    ):
        if type(result.get(key)) is int:
            events.append({"code": code, "count": result[key]})
    if job == "x":
        analysis = result.get("analysis") or {}
        if type(analysis.get("analyzed")) is int:
            events.append({"code": "analyzed", "count": analysis["analyzed"]})
        if type(analysis.get("failed")) is int and analysis["failed"]:
            events.append({"code": "analysis_failed_posts", "count": analysis["failed"]})
        digest = result.get("daily_sentiment")
        if isinstance(digest, dict) and result.get("kind") != "sentiment":
            events += sentiment_events(digest)
        for code, value in (
            ("analysis", "analysis_error"),
            ("media", "media_error"),
            ("profiles", "profiles_error"),
            ("daily_sentiment", "sentiment_error"),
        ):
            if (result.get(code) or {}).get("error"):
                events.append({"code": value})
                if code == "analysis":
                    # Why it failed, e.g. the DeepSeek balance is used up.
                    reason = normalize_reason(str(result[code]["error"]))
                    if reason != "error":
                        events.append({"code": reason})
                if status == "complete":
                    status = "partial"
        for source in result.get("sources") or []:
            handle = source.get("handle", "")
            if source.get("complete") is False and re.fullmatch(
                r"[A-Za-z0-9_]{1,25}", handle
            ):
                events.append(
                    {
                        "code": normalize_reason(source.get("reason") or ""),
                        "subject": handle,
                    }
                )
    warnings = Counter(
        str(message).partition(":")[0] for message in result.get("warnings") or []
    )
    for code in ("sort_latest_unavailable", "no_cards"):
        if warnings[code]:
            events.append({"code": code, "count": warnings[code]})
    if result.get("reason") or result.get("error") or raw in REASONS:
        events.append(
            {
                "code": normalize_reason(
                    result.get("reason") or result.get("error") or raw
                )
            }
        )
    if not events and status == "failed":
        events.append({"code": "error"})
    return {
        "id": anchor,
        "status": status,
        "started_at": started,
        "finished_at": finished,
        "events": events[:80],
    }


def workflow_runs(job, root, state):
    pattern = (
        "data/incoming/workflow-*/workflow-result.json"
        if job == "x"
        else "data/run-*/workflow-result.json"
    )
    paths = sorted(root.glob(pattern), reverse=True)[:MAX_RUNS]
    if job == "x":
        # Manual daily-sentiment backfills (run.sh sentiment) keep their own run records.
        paths += sorted(
            root.glob("data/incoming/sentiment-*/workflow-result.json"), reverse=True
        )[:MAX_RUNS]
    state_dir = root / "state"
    scheduler_log = state_dir / "scheduler.log"
    runs = {}
    for path in [state_dir / "workflow.json", *paths]:
        result = read_json(path)
        if job == "xhs" and path.name == "workflow-result.json":
            sample = read_json(path.with_name("digest.json")).get("sample") or {}
            result["relevant_posts"] = sample.get("posts_scanned")
        if run := workflow_run(job, result, state):
            # A per-run file is richer and finalized before the last-run file.
            runs[run["id"]] = run
    if job == "xhs":
        # Early launchd skips exit before a run directory exists. The latest
        # append-only log gives a verified upper bound for that skip's time.
        lines = tail(scheduler_log)
        if lines and scheduler_log.exists():
            try:
                last = json.loads(lines[-1])
                if last.get("status") == "skipped":
                    finished = datetime.fromtimestamp(
                        scheduler_log.stat().st_mtime
                    ).astimezone()
                    run = workflow_run(job, last, state, finished.isoformat())
                    if run:
                        runs[run["id"]] = run
            except (OSError, ValueError, AttributeError):
                pass
    # Compare actual instants even when a source uses a non-UTC offset.
    return sorted(
        runs.values(), key=lambda run: datetime.fromisoformat(run["id"]), reverse=True
    )[:MAX_RUNS]


def fear_greed_runs(path):
    runs = []
    for line in reversed(tail(path)):
        match = re.match(
            r"^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) (?:已同步 (\d+) 天|失败：)", line
        )
        if not match:
            continue
        finished = datetime.fromisoformat(match[1]).astimezone().isoformat()
        events = (
            [{"code": "days_synced", "count": int(match[2])}]
            if match[2]
            else [{"code": "error"}]
        )
        runs.append(
            {
                "id": finished,
                "finished_at": finished,
                "status": "complete" if match[2] else "failed",
                "events": events,
            }
        )
        if len(runs) == MAX_RUNS:
            break
    return runs


def machine_snapshot():
    result = command("/bin/launchctl", "print-disabled", f"gui/{os.getuid()}")
    disabled = result.stdout if result and result.returncode == 0 else ""
    x = scheduler("x-posts", disabled)
    if scheduler("x-posts-sentiment", disabled)["state"] == "running":
        x["state"] = "running"
    xhs = scheduler("xhs-daily", disabled)
    if scheduler("xhs-daily-manual", disabled)["state"] == "running":
        xhs["state"] = "running"
    fear = scheduler("fear-greed", disabled)
    x["runs"] = workflow_runs(
        "x", APP_SUPPORT / "x-worker/side-projects/x-posts", x["state"]
    )
    xhs["runs"] = workflow_runs(
        "xhs", APP_SUPPORT / "xhs-worker/side-projects/xhs-daily", xhs["state"]
    )
    fear["runs"] = fear_greed_runs(FEAR_LOG)
    return {"x": x, "xhs": xhs, "fear-greed": fear}


def report(origin, endpoint, token, payload):
    parsed = urlsplit(origin)
    local = parsed.hostname in {"127.0.0.1", "localhost", "::1"}
    if (
        not parsed.hostname
        or parsed.username
        or parsed.password
        or (parsed.scheme != "https" and not (parsed.scheme == "http" and local))
        or parsed.path.rstrip("/")
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError(
            "Use an HTTPS backend origin without a path, query or credentials."
        )
    request = Request(
        f"{origin.rstrip('/')}/api/v1/automation-reports/{endpoint}",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json", "X-Reporter-Token": token},
        method="PUT",
    )
    with urlopen(request, timeout=15) as response:
        if response.status == 204:
            return {}
        if response.status != 200:
            raise ValueError("Unexpected reporting API response")
        body = json.loads(response.read() or b"{}")
        return body if isinstance(body, dict) else {}


# Admin "run now" requests name these jobs; each maps to its launchd label.
RUN_LABELS = {
    "x": "x-posts",
    "x-sentiment": "x-posts-sentiment",
    "xhs": "xhs-daily-manual",
    "fear-greed": "fear-greed",
}


def start_requested(jobs):
    """Start each requested launchd job now. A job that is already running is left alone."""
    started = []
    for job in jobs:
        name = RUN_LABELS.get(job)
        if not name:
            continue
        result = command(
            "/bin/launchctl", "kickstart", f"gui/{os.getuid()}/app.kolvex.{name}"
        )
        if result and result.returncode == 0:
            started.append(job)
        else:
            print(f"Could not start {job} now.", file=sys.stderr)
    return started


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("job", choices=("mac", "person-updates"))
    parser.add_argument("--snapshot", type=Path, help="External Updates snapshot JSON")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print normalized data without sending it",
    )
    args = parser.parse_args()
    if (args.job == "person-updates") != bool(args.snapshot):
        parser.error("Use --snapshot only with person-updates.")
    payload = (
        machine_snapshot()
        if args.job == "mac"
        else json.loads(args.snapshot.read_text())
    )
    if args.dry_run:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return
    token_name = (
        "AUTOMATION_REPORTER_TOKEN"
        if args.job == "mac"
        else "PERSON_UPDATES_REPORTER_TOKEN"
    )
    origin, token = os.getenv("KOLVEX_API_URL"), os.getenv(token_name)
    if not origin or not token:
        parser.error(f"Set KOLVEX_API_URL and {token_name}.")
    try:
        response = report(origin, args.job, token, payload)
        if args.job == "mac" and start_requested(response.get("run_requests") or []):
            # Report again so the admin page shows the job running without waiting a cycle.
            time.sleep(3)
            report(origin, args.job, token, machine_snapshot())
    except HTTPError as error:
        parser.exit(1, f"Reporting failed (HTTP {error.code}).\n")
    except (URLError, TimeoutError, ValueError):
        parser.exit(1, "Could not submit the automation report.\n")


if __name__ == "__main__":
    main()
