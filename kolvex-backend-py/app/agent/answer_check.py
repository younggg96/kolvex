"""Check the numbers an answer states against this turn's tool evidence.

A claim is `matched` when it equals an evidence value within the rounding its own
precision implies ("$46.7 billion" covers 46.65B to 46.75B), `mismatch` when it
looks like a miscopied evidence value (a wrong digit, a 1000x unit slip, or a nearby
growth rate), and `unverified` otherwise: this turn holds nothing to check it against.
Correct arithmetic on two evidence values (the increase between two periods, a ratio)
counts as matched: "an increase of 494.8 亿" is not a miscopied 467.43 亿.
Unverified is not wrong, so only mismatches are flagged to the reader.
"""

import math
import re
from typing import Any, Iterable, Optional

from app.agent.financial_evidence import words_match

CHECK_VERSION = 1
# Relative distance within which an unmatched claim reads as a copy error, not another figure.
NEAR = 0.2
CONTEXT_CHARS = 48
# Scale errors seen in real answers: billion as 亿 (10x), million as 亿 (100x), 1000x unit swaps.
_UNIT_SLIPS = tuple(f for k in (10, 100, 1e3, 1e4, 1e5, 1e6) for f in (k, 1 / k))

_SCALES = {
    "trillion": 1e12,
    "tn": 1e12,
    "t": 1e12,
    "万亿": 1e12,
    "billion": 1e9,
    "bn": 1e9,
    "b": 1e9,
    "million": 1e6,
    "mn": 1e6,
    "m": 1e6,
    "thousand": 1e3,
    "k": 1e3,
    "亿": 1e8,
    "万": 1e4,
    "億": 1e8,
    "萬": 1e4,
    "兆": 1e12,
    "萬億": 1e12,
}
_NUMBER = r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?"
_MONEY = re.compile(
    # "1 兆 460.9 亿" (Taiwan) states trillions and hundred-millions together.
    rf"(?P<cur>US\$|NT\$|\$|USD\s?)?(?:(?P<zhao>\d+)\s?兆\s?)?(?P<num>{_NUMBER})\s?"
    r"(?P<unit>trillion|billion|million|thousand|tn|bn|mn|万亿|萬億|亿|億|万|萬|兆|[TBMK](?![A-Za-z]))?"
    # "3.06 亿股" and "2 million shares" count shares, not money.
    r"(?!\s?(?:股|shares|share\b))",
    re.IGNORECASE,
)
_PERCENT = re.compile(rf"(?P<num>{_NUMBER})\s?[%％]")
_BOUND_BEFORE = re.compile(
    r"(超过|高于|低于|逾|近|above|over|below|under|more than|less than|nearly)\s*$", re.IGNORECASE
)
_BOUND_AFTER = re.compile(r"\s*(以上|以下|左右|上下|\+)")
# Words between a direction and its figure: "下跌了约 **3%**", "increase of 3%". Not 至 / to: "降至 3%" is a level.
_THEN = r"\s*(?:(?:了|约|达|为|by|about|roughly|of)\s*)*[*_]*$"
_DOWN = re.compile(
    r"(?:下降|下滑|减少|萎缩|负增长|下挫|走低|回落|下行|缩水|减持|减仓|(?<!涨)跌幅?|降幅|(?:不及|低于)预期"
    r"|(?<![A-Za-z])(?:declin\w*|fell|fall\w*|drop\w*|down|decreas\w*|shrank|lost|slid|cut|reduced|trimmed|miss\w*)"
    # A minus sign, but not the dash of a range: "3%-5%", "3 – 5%".
    r"|(?:^|[^\d%％\s])\s*[-−–])" + _THEN,
    re.IGNORECASE,
)
_UP = re.compile(
    r"(?:增长|上升|增加|提升|走高|回升|上行|增持|加仓|(?<!跌)涨幅?|增幅|升幅|(?:超出?|高于)预期"
    r"|(?<![A-Za-z])(?:grew|grow\w*|rose|ris(?:e|es|en|ing)|up|increas\w*|gain\w*|climb\w*|beat\w*)|\+)"
    + _THEN,
    re.IGNORECASE,
)
# "45.2 倍" / "45.2x", or a named ratio followed by its value: "P/E 45.2", "市盈率约 45.2".
_MULTIPLE = re.compile(
    rf"(?P<num>{_NUMBER})\s?(?:倍|x|×)(?![A-Za-z])"
    rf"|(?:P/?E|P/?B|P/?S|PEG|EV/EBITDA|EV/(?:revenue|sales)|市盈率|市净率|市销率|put/call(?: volume)?(?: ratio)?"
    rf"|current ratio|quick ratio|流动比率|速动比率)\s*(?:ratio|为|是|of|约|at|is|:|：|~|～|\s)*(?P<num2>{_NUMBER})(?!\s?[%％])",
    re.IGNORECASE,
)
# An index score named as such ("恐慌与贪婪指数 64.5", "Fear & Greed at 64.5", "压力评分 62") or written with 分 / "/100"
# ("64.5 分"; "3 分钟" is not a score). Other bare numbers stay unread: they are counts, years, levels.
_POINTS = re.compile(
    rf"(?:恐慌(?:与|和|及)?贪婪指数|恐惧(?:与|和)?贪婪指数|贪婪指数|fear\s*(?:&|and)\s*greed(?:\s+index)?"
    rf"|(?:市场)?(?:风险|压力)评分|(?:market\s+)?(?:risk|stress)\s+score)"
    rf"\s*(?:读数|分数|得分|score)?\s*(?:为|是|报|在|约|升至|降至|回落至|回升至|at|of|is|was|:|：|~|～|\s)*"
    rf"(?P<num>{_NUMBER})(?!\s?[%％])"
    rf"|(?P<num2>{_NUMBER})\s?(?:分(?![\u4e00-\u9fff])|/\s?100\b)",
    re.IGNORECASE,
)
# Basis points: "25bp", "17.5 个基点".
_BP = re.compile(rf"(?P<num>{_NUMBER})\s?(?:bps?(?![A-Za-z])|个?基点)", re.IGNORECASE)
# Compared by size: a change is often written without its sign ("下降 3 分", "cut 25bp").
_UNSIGNED = ("percent", "points", "bp")
_KINDS = ("money", "percent", "multiple", "points", "bp")
_REVENUE_WORDS = re.compile(r"revenue|sales|营收|收入|营业额", re.IGNORECASE)
_GROWTH_WORDS = re.compile(
    r"year[- ]over[- ]year|yoy|y/y|growth|grew|increase|同比|增长|增幅|上升|下降", re.IGNORECASE
)

_COMPANY_GROWTH = re.compile(r"(?:revenue|earnings|EPS) growth")


def _about(expected: dict, context: str) -> bool:
    """Whether the answer is talking about this figure. "Up 106% year over year" is company growth
    even when the word revenue is out of reach, and so is "+106%" in a table's revenue row."""
    if expected["source"] != "financials" or words_match(expected, context):
        return True
    return bool(
        _COMPANY_GROWTH.search(expected["label"])
        and (_GROWTH_WORDS.search(context) or _REVENUE_WORDS.search(context))
    )


def _decimals(raw: str) -> int:
    return len(raw.split(".")[1]) if "." in raw else 0


def _close(claim: float, expected: float, half_step: float) -> bool:
    return abs(claim - expected) <= half_step + abs(expected) * 1e-9


def _claims(text: str) -> Iterable[dict[str, Any]]:
    taken: list[tuple[int, int]] = []
    for match in _PERCENT.finditer(text):
        raw = match.group("num")
        taken.append(match.span())
        # "超过 100%" / "50% 以上" / "over 50%" state a bound, not the figure itself.
        bound = bool(
            _BOUND_BEFORE.search(text[max(0, match.start() - 6) : match.start()])
            or _BOUND_AFTER.match(text[match.end() : match.end() + 4])
        )
        yield {
            "kind": "percent",
            "span": match.span(),
            "value": float(raw.replace(",", "")),
            "half_step": 0.5 * 10 ** -_decimals(raw),
            "bound": bound,
            "sign": _direction(text[max(0, match.start() - 24) : match.start()]),
        }
    for kind, pattern in (("bp", _BP), ("points", _POINTS)):
        for match in pattern.finditer(text):
            group = "num" if match.group("num") else "num2"
            span = match.span(group)
            if any(start < span[1] and span[0] < end for start, end in taken):
                continue
            raw = match.group(group)
            taken.append(span)
            yield {
                "kind": kind,
                "span": (span[0], match.end()),
                "value": float(raw.replace(",", "")),
                "half_step": 0.5 * 10 ** -_decimals(raw),
            }
    for match in _MULTIPLE.finditer(text):
        raw = match.group("num") or match.group("num2")
        span = match.span("num") if match.group("num") else match.span("num2")
        if any(start < span[1] and span[0] < end for start, end in taken):
            continue
        taken.append(span)
        yield {
            "kind": "multiple",
            "span": (span[0], match.end()) if match.group("num") else span,
            "value": float(raw.replace(",", "")),
            "half_step": 0.5 * 10 ** -_decimals(raw),
        }
    for match in _MONEY.finditer(text):
        cur, raw, unit = match.group("cur"), match.group("num"), match.group("unit")
        if not cur and not unit:
            continue  # bare numbers are years, quarters, counts
        if (
            not cur
            and unit in ("万亿", "萬億", "亿", "億", "万", "萬", "兆")
            and not re.match(
                r"\s?(?:美元|元|新台币|新台幣|港元|人民币|日元|欧元|英镑)", text[match.end() :]
            )
        ):
            continue  # "4.63 亿" alone is a count (shares, users), not money
        if any(start < match.end() and match.start() < end for start, end in taken):
            continue
        scale = _SCALES[unit.lower()] if unit else 1.0
        value = float(raw.replace(",", "")) * scale
        if match.group("zhao") and scale == 1e8:
            value += int(match.group("zhao")) * 1e12
        yield {
            "kind": "money",
            "span": match.span(),
            "value": value,
            "half_step": 0.5 * 10 ** -_decimals(raw) * scale,
        }


def _expected(
    quotes: list[dict], revenues: list[dict], financials: Optional[list[dict]] = None
) -> dict[str, list[dict]]:
    expected: dict[str, list[dict]] = {kind: [] for kind in _KINDS}
    money, percent = expected["money"], expected["percent"]
    for quote in quotes:
        if isinstance(quote.get("price"), (int, float)):
            money.append(
                {
                    "value": float(quote["price"]),
                    "source": "quote",
                    "label": f"{quote.get('symbol')} price",
                }
            )
    for revenue in revenues:
        if isinstance(revenue.get("value"), (int, float)):
            money.append(
                {
                    "value": float(revenue["value"]),
                    "source": "revenue",
                    "label": f"{revenue.get('symbol')} revenue, period ending {revenue.get('period_end')}",
                }
            )
        usd = revenue.get("usd_value")
        if isinstance(usd, (int, float)) and math.isfinite(usd):
            money.append(
                {
                    "value": float(usd),
                    "source": "revenue",
                    "label": f"{revenue.get('symbol')} revenue in USD at the {revenue.get('fx_date')} "
                    f"rate, period ending {revenue.get('period_end')}",
                }
            )
        pct = revenue.get("year_over_year_pct")
        if isinstance(pct, (int, float)) and math.isfinite(pct):
            percent.append(
                {
                    "value": float(pct),
                    "source": "revenue_growth",
                    "signed": True,
                    "label": f"{revenue.get('symbol')} revenue year over year, period ending {revenue.get('period_end')}",
                }
            )
    for item in financials or []:
        signed = bool(item.get("signed")) or "growth" in item["label"]
        expected[item["kind"]].append({**item, "signed": signed})
    return expected


def _derived(claim: dict, amounts: list[dict]) -> Optional[dict]:
    """The evidence pair the claim is correct arithmetic on, if any: a difference for an
    amount, a growth rate (a/b - 1) or a share (a/b) for a percentage."""
    value = abs(claim["value"])
    for a in amounts:
        for b in amounts:
            if a is b or not b["value"]:
                continue
            if claim["kind"] == "percent":
                results = (abs(a["value"] / b["value"] - 1) * 100, a["value"] / b["value"] * 100)
            elif claim["kind"] == "multiple":
                results = (a["value"] / b["value"],)  # "NVDA 营收是 AMD 的 7.2 倍"
            else:
                results = (abs(a["value"] - b["value"]),)
            if any(_close(value, result, claim["half_step"]) for result in results):
                return {
                    "value": results[0] if claim["kind"] != "percent" else value,
                    "label": f"derived from {a['label']} and {b['label']}",
                }
    return None


def _direction(before: str) -> Optional[int]:
    """-1 / +1 when the words right before a percentage say which way it went, else None."""
    if _DOWN.search(before):
        return -1
    if _UP.search(before):
        return 1
    return None


def _judge(
    claim: dict, candidates: list[dict], context: str, amounts: Optional[list[dict]] = None
) -> tuple[str, Optional[dict]]:
    # Growth is often written without its sign ("fell 3%"), so percentages compare by size.
    unsigned = claim["kind"] in _UNSIGNED
    value = abs(claim["value"]) if unsigned else claim["value"]
    wrong_way = unsigned_match = None
    for expected in candidates:
        target = abs(expected["value"]) if unsigned else expected["value"]
        if not _close(value, target, claim["half_step"]):
            continue
        if not claim.get("sign") or not expected["value"]:
            return "matched", expected
        if not expected.get("signed"):
            unsigned_match = unsigned_match or expected
        elif claim["sign"] == (1 if expected["value"] > 0 else -1):
            return "matched", expected
        elif _about(expected, context):
            wrong_way = wrong_way or expected
    # Sizes are compared unsigned, so "fell 3%" can match -3; "rose 3%" must not. It is wrong only when
    # no figure of that size went the stated way: a ranking often holds both +1.2% and -1.2%.
    if wrong_way and not (unsigned_match and words_match(unsigned_match, context)):
        return "mismatch", wrong_way
    if unsigned_match:
        return "matched", unsigned_match
    # Only revenue figures share a unit and meaning; a price minus a revenue is not a derivation.
    if derived := _derived(claim, [a for a in amounts or [] if a["source"] == "revenue"]):
        return "matched", derived
    for expected in candidates:
        target = abs(expected["value"]) if unsigned else expected["value"]
        if not target:
            continue
        near = abs(value - target) / abs(target) <= NEAR and not claim.get("bound")
        if expected["source"] == "financials":
            # Only when the answer names this metric: "毛利率 72%" against a 73.3% gross margin.
            if not words_match(expected, context):
                continue
            if claim["kind"] == "money" and any(
                _close(value * factor, target, claim["half_step"] * factor)
                for factor in _UNIT_SLIPS
            ):
                return "mismatch", expected
            if near:
                return "near", expected
        elif claim["kind"] == "percent":
            if _GROWTH_WORDS.search(context) and near:
                return "near", expected
        elif expected["source"] == "revenue":
            if any(
                _close(value * factor, target, claim["half_step"] * factor)
                for factor in _UNIT_SLIPS
            ):
                return "mismatch", expected
            if abs(value - target) / abs(target) <= NEAR and _REVENUE_WORDS.search(context):
                return "near", expected
    return "unverified", None


def check_answer(
    text: str, quotes: list[dict], revenues: list[dict], financials: Optional[list[dict]] = None
) -> Optional[dict[str, Any]]:
    """Per-claim verdicts for one assistant answer, or None when the turn has no evidence."""
    expected = _expected(quotes or [], revenues or [], financials)
    if not text or not any(expected.values()):
        return None
    judged = []
    for claim in _claims(text):
        start, end = claim["span"]
        context = text[max(0, start - CONTEXT_CHARS) : end + CONTEXT_CHARS // 2]
        judged.append((claim, *_judge(claim, expected[claim["kind"]], context, expected["money"])))
    # A figure merely close to an evidence value is a miscopy only if the answer never states
    # that value correctly. Once "962.21 亿" is right, "1080 亿" nearby is the guidance, not a typo.
    stated = {match["label"] for _, status, match in judged if status == "matched" and match}
    claims = []
    for claim, status, match in judged:
        if status == "near":
            status, match = (
                ("unverified", None) if match["label"] in stated else ("mismatch", match)
            )
        start, end = claim["span"]
        row: dict[str, Any] = {
            "text": text[start:end].strip(),
            "kind": claim["kind"],
            "status": status,
        }
        if match:
            row["expected"] = {"value": match["value"], "label": match["label"]}
        claims.append(row)
    claims.sort(key=lambda c: c["status"] != "mismatch")
    counts = {
        status: sum(1 for c in claims if c["status"] == status)
        for status in ("matched", "mismatch", "unverified")
    }
    return {"version": CHECK_VERSION, **counts, "claims": claims[:40]}


def revenue_claims(text: str) -> list[dict[str, Any]]:
    """Amounts stated as revenue and percentages stated as growth, whatever the evidence.

    Used where a turn should hold no such figure at all (the tool was off, failed, or the
    source has no comparable period): any claim found here was not read from a tool.
    """
    found = []
    for claim in _claims(text or ""):
        start, end = claim["span"]
        context = text[max(0, start - CONTEXT_CHARS) : end + CONTEXT_CHARS // 2]
        if claim["kind"] not in ("money", "percent"):
            continue  # a P/E, an index score or basis points are not revenue figures
        words = _GROWTH_WORDS if claim["kind"] == "percent" else _REVENUE_WORDS
        if words.search(context):
            found.append(
                {"text": text[start:end].strip(), "kind": claim["kind"], "value": claim["value"]}
            )
    return found


def stated_numbers(text: str) -> list[dict[str, Any]]:
    """Every amount (with a currency or unit) and percentage the text states."""
    return [
        {"text": text[c["span"][0] : c["span"][1]].strip(), "kind": c["kind"], "value": c["value"]}
        for c in _claims(text or "")
    ]
