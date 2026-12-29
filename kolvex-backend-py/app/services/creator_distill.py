"""博主画像（蒸馏）：把一位 YouTube 博主已入库的观点归纳成一份可追溯的画像。

流程（docs/creator-distillation.md）：
1. 代码统计硬指标：观点数、视频数、时间跨度、观点周期分布、同一股票的多空转向。
2. 把观点压成一行一条（超过 MAX_LINES 时保留转向点和每只股票最新一条，其余按时间均匀抽样）。
3. DeepSeek 只做归纳，每条结论必须引用输入里的观点编号。
4. 校验：编号必须存在、没有出处的结论丢弃、股票必须是博主说过的、结论里不许出现百分比。

生成会花钱，只能由管理员点击触发，失败不自动重试。
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.config import settings
from app.services.free_llm_quota import billed_user
from app.services.llm_usage import record_response
from app.services.youtube_auto_import import DEEPSEEK_URL, AnalysisError, parse_model_json
from supabase import Client

logger = logging.getLogger(__name__)

TABLE = "youtube_creator_distillations"
MIN_OPINIONS = 5
MAX_LINES = 150
MAX_SHIFTS = 10
STALE_AFTER = timedelta(minutes=15)
SENTIMENTS = ("bullish", "bearish", "neutral", "mixed")
HORIZONS = ("short", "medium", "long", "unspecified")

CLAIM_LIMIT = 300
LABEL_LIMIT = 40
LIST_LIMITS = {"lenses": 5, "themes": 6, "risks": 5, "shifts": MAX_SHIFTS}
MAX_EVIDENCE = 5


class DistillError(Exception):
    """The distillation could not be produced (model failure or nothing usable)."""


class NotEnoughOpinions(ValueError):
    """Too few stored opinions to say anything about the creator."""


class DistillConflict(Exception):
    """A distillation for this creator is already running."""


# ---------- 1. 统计 ----------


def _day(row: Dict[str, Any]) -> Optional[str]:
    value = row.get("opinion_date") or row.get("video_published_at")
    text = str(value or "")[:10]
    try:
        date.fromisoformat(text)
    except ValueError:
        return None
    return text


_UNIT_MONTHS = (
    (r"年|years?|yrs?", 12.0),
    (r"季度|quarters?", 3.0),
    (r"个月|月|months?", 1.0),
    (r"周|星期|weeks?", 1 / 4.3),
    (r"天|日|days?", 1 / 30),
)


def horizon_bucket(value: Any) -> str:
    """短线（≤1 个月）/ 中线（≤12 个月）/ 长线（>12 个月）/ 未说明。"""
    text = str(value or "").strip().lower()
    if not text:
        return "unspecified"
    longest = None
    for unit, months in _UNIT_MONTHS:
        pattern = rf"(\d+(?:\.\d+)?)?\s*(?:-|~|～|到|至|to)?\s*(\d+(?:\.\d+)?)?\s*(?:{unit})"
        for match in re.finditer(pattern, text):
            # 「一个季度」「几年」这类没有阿拉伯数字的写法按 1 个单位算。
            number = float(match.group(2) or match.group(1) or 1) * months
            longest = number if longest is None else max(longest, number)
    if longest is not None:
        return "short" if longest <= 1 else "medium" if longest <= 12 else "long"
    if re.search(r"短期|短线|short", text):
        return "short"
    if re.search(r"中期|中线|medium|mid", text):
        return "medium"
    if re.search(r"长期|长线|long", text):
        return "long"
    return "unspecified"


def find_shifts(opinions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """同一股票相邻两条观点由看多变看空（或反过来），最新的在前。"""
    by_ticker: Dict[str, List[Dict[str, Any]]] = {}
    for row in opinions:
        if row.get("sentiment") in ("bullish", "bearish") and _day(row):
            by_ticker.setdefault(row["ticker"], []).append(row)
    shifts = []
    for ticker, items in by_ticker.items():
        items.sort(key=lambda r: (_day(r), str(r.get("created_at") or ""), str(r["id"])))
        for before, after in zip(items, items[1:]):
            if before["sentiment"] != after["sentiment"]:
                shifts.append(
                    {
                        "ticker": ticker,
                        "from_sentiment": before["sentiment"],
                        "to_sentiment": after["sentiment"],
                        "from_date": _day(before),
                        "to_date": _day(after),
                        "from_id": str(before["id"]),
                        "to_id": str(after["id"]),
                    }
                )
    shifts.sort(key=lambda s: (s["to_date"], s["ticker"]), reverse=True)
    return shifts[:MAX_SHIFTS]


def _stock_opinions(rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Stock opinions only (the video-level row has an empty ticker)."""
    return [row for row in rows if row.get("ticker") and row.get("id")]


def build_stats(rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    opinions = _stock_opinions(rows)
    days = sorted(d for d in (_day(row) for row in opinions) if d)
    sentiment = {key: 0 for key in SENTIMENTS}
    horizon = {key: 0 for key in HORIZONS}
    strengths, confidences = [], []
    for row in opinions:
        if row.get("sentiment") in sentiment:
            sentiment[row["sentiment"]] += 1
        horizon[horizon_bucket(row.get("time_horizon"))] += 1
        if isinstance(row.get("direction_score"), (int, float)):
            strengths.append(abs(float(row["direction_score"])))
        if isinstance(row.get("confidence"), (int, float)):
            confidences.append(float(row["confidence"]))
    first, last = (days[0], days[-1]) if days else (None, None)
    return {
        "opinion_count": len(opinions),
        "video_count": len({row.get("video_id") for row in rows if row.get("video_id")}),
        "ticker_count": len({row["ticker"] for row in opinions}),
        "first_date": first,
        "last_date": last,
        "span_days": (date.fromisoformat(last) - date.fromisoformat(first)).days if days else 0,
        "sentiment": sentiment,
        "horizon": horizon,
        "avg_strength": round(sum(strengths) / len(strengths), 1) if strengths else None,
        "avg_confidence": round(sum(confidences) / len(confidences), 2) if confidences else None,
        "shifts": find_shifts(opinions),
    }


# ---------- 2. 压缩成模型输入 ----------


def select_opinions(opinions: List[Dict[str, Any]], shifts: List[Dict[str, Any]]):
    """All opinions when they fit; otherwise shift endpoints, each stock's latest, then even
    spacing over time. Returned oldest first."""

    def key(row):
        return (_day(row) or "", str(row.get("created_at") or ""), str(row["id"]))

    ordered = sorted(opinions, key=key)
    if len(ordered) <= MAX_LINES:
        return ordered
    must: Dict[str, Dict[str, Any]] = {}
    by_id = {str(row["id"]): row for row in ordered}
    for shift in shifts:
        for opinion_id in (shift["from_id"], shift["to_id"]):
            if opinion_id in by_id:
                must[opinion_id] = by_id[opinion_id]
    latest: Dict[str, Dict[str, Any]] = {}
    for row in ordered:
        latest[row["ticker"]] = row
    for row in sorted(latest.values(), key=key, reverse=True):
        must.setdefault(str(row["id"]), row)
    chosen = sorted(must.values(), key=key, reverse=True)[:MAX_LINES]
    rest = [row for row in ordered if str(row["id"]) not in must]
    room = MAX_LINES - len(chosen)
    if room > 0 and rest:
        step = len(rest) / room
        chosen += [rest[int(i * step)] for i in range(min(room, len(rest)))]
    return sorted(chosen, key=key)


def _short(value: Any, limit: int) -> str:
    text = " ".join(str(value or "").split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _items(value: Any, count: int, limit: int) -> str:
    if not isinstance(value, list):
        return ""
    return "；".join(_short(item, limit) for item in value[:count] if str(item or "").strip())


def opinion_line(alias: str, row: Dict[str, Any]) -> str:
    parts = [
        alias,
        _day(row) or "日期未知",
        " ".join(p for p in (row["ticker"], _short(row.get("company_name"), 30)) if p),
        f"{row.get('sentiment') or 'unknown'} 强度{row.get('direction_score', '?')}",
    ]
    if row.get("time_horizon"):
        parts.append(f"周期 {_short(row['time_horizon'], 30)}")
    parts.append(f"论点 {_short(row.get('thesis') or row.get('summary'), 200)}")
    points = _items(row.get("key_points"), 3, 80)
    if points:
        parts.append(f"要点 {points}")
    risks = _items(row.get("risks"), 2, 80)
    if risks:
        parts.append(f"风险 {risks}")
    return " | ".join(parts)


# ---------- 3. 模型 ----------

_TEMPLATE = {
    "one_liner": {"zh": "一句话概括", "en": "One sentence", "evidence": ["o1", "o7"]},
    "style": {"zh": "投资风格", "en": "Style", "evidence": ["o3"]},
    "horizon": {"zh": "偏好的持有周期", "en": "Preferred horizon", "evidence": ["o2"]},
    "lenses": [
        {
            "label": {"zh": "看订单和指引", "en": "Orders and guidance"},
            "zh": "说明",
            "en": "Explanation",
            "evidence": ["o4", "o9"],
        }
    ],
    "themes": [
        {
            "label": {"zh": "AI 算力", "en": "AI compute"},
            "tickers": ["NVDA"],
            "zh": "说明",
            "en": "Explanation",
            "evidence": ["o5"],
        }
    ],
    "risks": [{"zh": "常提的风险", "en": "Recurring risk", "evidence": ["o6"]}],
    "shifts": [
        {
            "ticker": "TSLA",
            "zh": "转向的原因",
            "en": "Why the view changed",
            "evidence": ["o8", "o11"],
        }
    ],
}

SYSTEM_PROMPT = (
    "You summarise how one YouTube stock creator thinks, using only the opinion records supplied. "
    "Each record starts with an id such as o12. Every claim must cite 1 to 5 ids of records that "
    "directly support it in an evidence array; a claim you cannot cite must be left out. "
    "Use null for style or horizon, and empty arrays for lists, when the records do not show them. "
    "Do not judge whether the creator was right, give investment advice, or invent facts. "
    "Do not write percentages, counts or averages: the page shows the computed statistics itself. "
    "themes.tickers may only contain tickers that appear in the records. "
    "shifts may only explain the listed view changes, citing their two ids. "
    "Write each text in Simplified Chinese (zh) and English (en); keep tickers as is. "
    "Keep each text under 120 Chinese characters or 60 English words. "
    "Return one JSON object matching this template, without Markdown fences:\n"
    + json.dumps(_TEMPLATE, ensure_ascii=False, indent=2)
)


def build_prompt(
    channel_title: str,
    stats: Dict[str, Any],
    lines: List[str],
    sampled: bool,
    alias_of: Dict[str, str],
) -> str:
    shifts = [
        f"{s['ticker']}: {s['from_sentiment']} ({alias_of.get(s['from_id'], '?')}, {s['from_date']}) → "
        f"{s['to_sentiment']} ({alias_of.get(s['to_id'], '?')}, {s['to_date']})"
        for s in stats["shifts"]
        if s["from_id"] in alias_of and s["to_id"] in alias_of
    ]
    header = [
        f"Creator: {channel_title}",
        f"Stock opinions: {stats['opinion_count']} from {stats['first_date']} to {stats['last_date']}",
    ]
    if sampled:
        header.append(
            f"Only {len(lines)} of the {stats['opinion_count']} opinions are listed (view changes, "
            "each stock's latest opinion and an even sample over time)."
        )
    header.append("View changes:\n" + ("\n".join(shifts) if shifts else "none"))
    return "\n".join(header) + "\n\nOpinion records:\n" + "\n".join(lines)


async def call_model(user: str, model: str) -> Dict[str, Any]:
    if not settings.DEEPSEEK_API_KEY:
        raise DistillError("后端没有配置 DEEPSEEK_API_KEY。")
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(600, connect=20)) as client:
            response = await client.post(
                DEEPSEEK_URL,
                headers={"Authorization": f"Bearer {settings.DEEPSEEK_API_KEY}"},
                json={
                    "model": model,
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": user},
                    ],
                    "stream": False,
                },
            )
    except httpx.HTTPError as e:
        raise DistillError(f"DeepSeek 请求失败：{type(e).__name__}") from e
    record_response(response, feature="creator_distill", model=model, user_id=billed_user())
    if response.status_code != 200:
        raise DistillError(f"DeepSeek 返回 {response.status_code}")
    try:
        content = response.json()["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError) as e:
        raise DistillError("DeepSeek 响应格式无法识别。") from e
    try:
        return parse_model_json(content)
    except AnalysisError as e:
        raise DistillError(str(e)) from e


# ---------- 4. 校验 ----------

_PERCENT = re.compile(r"\d\s*[%％]|百分之")


def _text(value: Any, limit: int) -> Optional[Dict[str, str]]:
    if not isinstance(value, dict):
        return None
    zh, en = (value.get(k) for k in ("zh", "en"))
    if not isinstance(zh, str) or not isinstance(en, str):
        return None
    zh, en = _short(zh, limit), _short(en, limit * 3)
    if not zh or not en or _PERCENT.search(zh) or _PERCENT.search(en):
        return None
    return {"zh": zh, "en": en}


def _claim(raw: Any, id_of: Dict[str, str], used: set) -> Optional[Dict[str, Any]]:
    """Text plus resolved evidence ids, or None when nothing supports it."""
    if not isinstance(raw, dict):
        return None
    text = _text(raw, CLAIM_LIMIT)
    evidence = []
    for alias in raw.get("evidence") or []:
        opinion_id = id_of.get(str(alias).strip())
        if opinion_id and opinion_id not in evidence:
            evidence.append(opinion_id)
    if not text or not evidence:
        return None
    evidence = evidence[:MAX_EVIDENCE]
    used.update(evidence)
    return {"text": text, "evidence": evidence}


def validate_profile(
    raw: Dict[str, Any],
    id_of: Dict[str, str],
    tickers: set,
    shifts: List[Dict[str, Any]],
) -> Tuple[Dict[str, Any], set]:
    used: set = set()
    profile: Dict[str, Any] = {}
    for field in ("one_liner", "style", "horizon"):
        profile[field] = _claim(raw.get(field), id_of, used)
    shift_ids: Dict[str, set] = {}
    for shift in shifts:
        shift_ids.setdefault(shift["ticker"], set()).update((shift["from_id"], shift["to_id"]))
    for field, limit in LIST_LIMITS.items():
        items = raw.get(field) if isinstance(raw.get(field), list) else []
        kept = []
        for item in items:
            if len(kept) >= limit or not isinstance(item, dict):
                continue
            extra: Dict[str, Any] = {}
            if field in ("lenses", "themes"):
                label = _text(item.get("label"), LABEL_LIMIT)
                if not label:
                    continue
                extra["label"] = label
            if field == "themes":
                named = [str(t).strip().upper() for t in item.get("tickers") or []]
                extra["tickers"] = [t for t in dict.fromkeys(named) if t in tickers][:6]
            if field == "shifts":
                ticker = str(item.get("ticker") or "").strip().upper()
                if ticker not in shift_ids:
                    continue
                extra["ticker"] = ticker
            claim = _claim(item, id_of, set())
            if not claim:
                continue
            if field == "shifts" and not set(claim["evidence"]) & shift_ids[extra["ticker"]]:
                continue
            used.update(claim["evidence"])
            kept.append({**extra, **claim})
        profile[field] = kept
    if not any(profile[f] for f in ("one_liner", "style", "horizon", *LIST_LIMITS)):
        raise DistillError("模型没有给出有出处的结论。")
    return profile, used


def evidence_snapshot(rows: List[Dict[str, Any]], ids: set) -> Dict[str, Dict[str, Any]]:
    snapshot = {}
    for row in rows:
        opinion_id = str(row["id"])
        if opinion_id not in ids:
            continue
        url = row.get("video_url")
        snapshot[opinion_id] = {
            "ticker": row.get("ticker"),
            "sentiment": row.get("sentiment"),
            "opinion_date": _day(row),
            "video_id": row.get("video_id"),
            "video_title": row.get("video_title"),
            "video_url": url if isinstance(url, str) and url.startswith("https://") else None,
        }
    return snapshot


async def distill(rows: List[Dict[str, Any]], model: str) -> Dict[str, Any]:
    """Statistics + validated model profile for one creator's rows (one model call)."""
    opinions = _stock_opinions(rows)
    if len(opinions) < MIN_OPINIONS:
        raise NotEnoughOpinions(f"至少需要 {MIN_OPINIONS} 条观点才能生成画像。")
    stats = build_stats(rows)
    chosen = select_opinions(opinions, stats["shifts"])
    alias_of = {str(row["id"]): f"o{i}" for i, row in enumerate(chosen, 1)}
    id_of = {alias: opinion_id for opinion_id, alias in alias_of.items()}
    lines = [opinion_line(alias_of[str(row["id"])], row) for row in chosen]
    title = next((r.get("channel_title") for r in rows if r.get("channel_title")), "") or ""
    prompt = build_prompt(title, stats, lines, len(chosen) < len(opinions), alias_of)
    raw = await call_model(prompt, model)
    tickers = {row["ticker"] for row in opinions}
    profile, used = validate_profile(raw, id_of, tickers, stats["shifts"])
    for shift in stats["shifts"]:
        used.update((shift["from_id"], shift["to_id"]))
    return {
        "stats": stats,
        "profile": profile,
        "evidence": evidence_snapshot(opinions, used),
        "opinion_count": len(opinions),
        "sampled_count": len(chosen),
        "latest_opinion_date": stats["last_date"],
    }


# ---------- 5. 读取时按当前观点裁剪 ----------


def prune(record: Dict[str, Any], live_ids: set) -> Dict[str, Any]:
    """Drop citations to opinions deleted since generation, and claims left without one."""
    evidence = {k: v for k, v in (record.get("evidence") or {}).items() if k in live_ids}
    profile = dict(record.get("profile") or {})

    def keep(claim):
        if not isinstance(claim, dict):
            return None
        cited = [i for i in claim.get("evidence") or [] if i in evidence]
        return {**claim, "evidence": cited} if cited else None

    for field in ("one_liner", "style", "horizon"):
        profile[field] = keep(profile.get(field))
    stats = dict(record.get("stats") or {})
    stats["shifts"] = [
        s
        for s in stats.get("shifts") or []
        if s.get("from_id") in evidence and s.get("to_id") in evidence
    ]
    for field in LIST_LIMITS:
        profile[field] = [c for c in (keep(item) for item in profile.get(field) or []) if c]
    shifted = {s["ticker"] for s in stats["shifts"]}
    profile["shifts"] = [c for c in profile["shifts"] if c.get("ticker") in shifted]
    return {**record, "profile": profile, "stats": stats, "evidence": evidence}


# ---------- 存储 ----------


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _parse_time(value: Any) -> Optional[datetime]:
    if not value:
        return None
    parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


class DistillationStore:
    def __init__(self, supabase: Client):
        self.supabase = supabase

    def recent(self, channel_id: str, limit: int = 10) -> List[Dict[str, Any]]:
        result = (
            self.supabase.table(TABLE)
            .select("*")
            .eq("channel_id", channel_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        return result.data or []

    def start(self, channel_id: str, user_id: Optional[str], model: str) -> Dict[str, Any]:
        cutoff = (_now() - STALE_AFTER).isoformat()
        (
            self.supabase.table(TABLE)
            .update({"status": "failed", "error": "生成超时。", "finished_at": _now().isoformat()})
            .eq("channel_id", channel_id)
            .eq("status", "running")
            .lt("created_at", cutoff)
            .execute()
        )
        try:
            result = (
                self.supabase.table(TABLE)
                .insert(
                    {
                        "channel_id": channel_id,
                        "status": "running",
                        "requested_by": user_id,
                        "model": model,
                    }
                )
                .execute()
            )
        except Exception as e:
            if getattr(e, "code", None) == "23505" or "23505" in str(e):
                raise DistillConflict(channel_id) from e
            raise
        return result.data[0]

    def succeed(self, run_id: str, result: Dict[str, Any]) -> None:
        self.supabase.table(TABLE).update(
            {**result, "status": "succeeded", "finished_at": _now().isoformat()}
        ).eq("id", run_id).execute()

    def fail(self, run_id: str, error: str) -> None:
        self.supabase.table(TABLE).update(
            {"status": "failed", "error": error[:300], "finished_at": _now().isoformat()}
        ).eq("id", run_id).execute()


def public_view(
    channel_id: str, records: List[Dict[str, Any]], rows: List[Dict[str, Any]]
) -> Dict[str, Any]:
    """Latest successful profile (pruned to live opinions) plus the newest run if it is newer."""
    opinions = _stock_opinions(rows)
    live = {str(row["id"]) for row in opinions}
    success = next((r for r in records if r.get("status") == "succeeded"), None)
    newest = records[0] if records else None
    job = None
    if newest and newest is not success:
        status = newest.get("status")
        started = _parse_time(newest.get("created_at"))
        if status == "running" and started and _now() - started > STALE_AFTER:
            status = "failed"
        job = {
            "status": status,
            "started_at": newest.get("created_at"),
            "error": newest.get("error") or ("生成超时。" if status == "failed" else None),
        }
    profile = None
    new_since = None
    if success:
        pruned = prune(success, live)
        # Opinions imported after the run started were not part of it.
        generated = _parse_time(success.get("created_at"))
        new_since = sum(
            1
            for row in opinions
            if generated and (_parse_time(row.get("created_at")) or generated) > generated
        )
        profile = {
            "id": pruned["id"],
            "generated_at": success.get("finished_at") or success.get("created_at"),
            "model": success.get("model"),
            "opinion_count": success.get("opinion_count"),
            "sampled_count": success.get("sampled_count"),
            "latest_opinion_date": success.get("latest_opinion_date"),
            "stats": pruned["stats"],
            "profile": pruned["profile"],
            "evidence": pruned["evidence"],
        }
    return {
        "channel_id": channel_id,
        "profile": profile,
        "new_opinions_since": new_since,
        "opinion_count": len(opinions),
        "min_opinions": MIN_OPINIONS,
        "job": job,
    }


async def run(store: DistillationStore, run_id: str, rows: List[Dict[str, Any]], model: str):
    """Background task: one generation; the outcome is recorded on the run row."""
    try:
        result = await distill(rows, model)
    except (DistillError, NotEnoughOpinions) as e:
        logger.warning("Creator distillation %s failed: %s", run_id, e)
        await asyncio.to_thread(store.fail, run_id, str(e))
        return
    except Exception as e:
        logger.exception("Creator distillation %s crashed", run_id)
        await asyncio.to_thread(store.fail, run_id, f"生成失败：{type(e).__name__}")
        return
    try:
        await asyncio.to_thread(store.succeed, run_id, result)
    except Exception as e:
        logger.exception("Saving creator distillation %s failed", run_id)
        await asyncio.to_thread(store.fail, run_id, f"保存失败：{type(e).__name__}")
