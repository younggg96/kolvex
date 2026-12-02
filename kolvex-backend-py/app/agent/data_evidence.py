"""Checkable figures from the macro, FedWatch, Fear & Greed, market-risk, social-sentiment, valuation, 13F and
options-flow tools.

Same evidence shape as financial_evidence.py (value, kind, label, the words that name the metric), so
answer_check calls a nearby number a miscopy only when the answer is talking about that metric.
Earlier readings (previous values, recent history) are evidence too: "前值 2.9%" is not a miscopied 2.7%.
"""

import re
from typing import Any, Callable, Optional

_PCT_WORDS = {
    "cpi": r"CPI|通胀|inflation",
    "pce": r"PCE",
    "unemployment": r"失业率|unemployment",
    "gdp": r"GDP",
    "2y": r"2\s*年|2-year|two-year|2Y",
    "10y": r"10\s*年|10-year|ten-year|10Y",
    "30y": r"30\s*年|30-year|thirty-year|30Y",
    "spread": r"利差|spread",
}


def _number(value: Any) -> Optional[float]:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    value = float(value)
    return value if value == value and abs(value) != float("inf") else None


def _item(value: Any, kind: str, label: str, words: str, signed: bool = False) -> Optional[dict]:
    number = _number(value)
    if number is None:
        return None
    return {
        "value": number,
        "kind": kind,
        "source": "financials",
        "label": label,
        "words": words,
        "signed": signed,
    }


def _macro_words(indicator: dict) -> str:
    text = " ".join(str(indicator.get(k) or "") for k in ("id", "name_en", "name_zh")).lower()
    words = [w for key, w in _PCT_WORDS.items() if key in text]
    names = [str(indicator.get(k)) for k in ("name_zh", "name_en") if indicator.get(k)]
    return "|".join(words + [re.escape(n) for n in names]) or r"(?!)"


def macro(data: dict) -> list[dict]:
    items = []
    for ind in data.get("indicators") or []:
        if not isinstance(ind, dict) or ind.get("unit") != "%":
            continue  # Payrolls in thousands, index levels: no unit the answer check reads.
        name, words = ind.get("name_en") or ind.get("id"), _macro_words(ind)
        items.append(
            _item(ind.get("value"), "percent", f"{name} {ind.get('period')} (macro)", words)
        )
        items.append(
            _item(
                ind.get("previous_value"),
                "percent",
                f"{name} {ind.get('previous_period')} (macro)",
                words,
            )
        )
        for point in ind.get("recent") or []:
            value = point.get("value") if isinstance(point, dict) else point
            when = point.get("period") or point.get("date") if isinstance(point, dict) else ""
            items.append(_item(value, "percent", f"{name} {when} (macro history)", words))
    return items


def valuation(data: dict) -> list[dict]:
    symbol = str(data.get("symbol") or "").upper()
    reference = r"参考|reference|保守|中性|乐观|基准|conservative|base|optimistic"
    items = [
        _item(
            data.get("current_pe"), "multiple", f"{symbol} current P/E (valuation)", r"P/?E|市盈率"
        ),
        _item(
            data.get("ttm_diluted_eps"),
            "money",
            f"{symbol} TTM diluted EPS (valuation)",
            r"EPS|每股收益",
        ),
        _item(
            data.get("price"),
            "money",
            f"{symbol} price on {data.get('price_date')} (valuation)",
            r"价|price|close|收盘",
        ),
        _item(
            (data.get("pe_reference") or {}).get("current_pe_percentile_pct"),
            "percent",
            f"{symbol} P/E percentile (valuation)",
            r"分位|percentile",
        ),
    ]
    for edge in ("low", "high"):
        items.append(
            _item(
                (data.get("past_year_pe_range") or {}).get(edge),
                "multiple",
                f"{symbol} past-year P/E {edge} (valuation)",
                r"P/?E|市盈率|区间|range",
            )
        )
    for s in data.get("scenarios") or []:
        name = s.get("name")
        items += [
            _item(
                s.get("target_pe"),
                "multiple",
                f"{symbol} {name} P/E (valuation)",
                r"P/?E|市盈率|" + reference,
            ),
            _item(
                s.get("reference_value"),
                "money",
                f"{symbol} {name} reference value (valuation)",
                reference,
            ),
            _item(
                s.get("premium_discount_pct"),
                "percent",
                f"{symbol} distance to {name} value (valuation)",
                r"溢价|折价|高出|低于|premium|discount|above|below|距离",
            ),
        ]
    return items


_WEIGHT = r"权重|占比|仓位|weight|portfolio"
_CHANGE = r"减持|增持|加仓|减仓|变化|变动|reduc|increas|chang|cut|add"
_VALUE = r"市值|价值|持仓|value|worth|stake"


def _holding_items(owner: str, h: dict) -> list[dict]:
    ticker = h.get("ticker") or ""
    who = f"{owner} {ticker}".strip()
    return [
        _item(h.get("portfolio_weight_pct"), "percent", f"{who} portfolio weight (13F)", _WEIGHT),
        _item(
            h.get("change_percent"),
            "percent",
            f"{who} change in shares (13F)",
            _CHANGE,
            signed=True,
        ),
        _item(h.get("value_usd"), "money", f"{who} position value (13F)", _VALUE),
    ]


def superinvestor(data: dict) -> list[dict]:
    owner = str(data.get("manager") or "")
    items = []
    for key in ("top_holdings", "new", "increased", "reduced", "exited"):
        for h in data.get(key) or []:
            if isinstance(h, dict):
                items += _holding_items(owner, h)
    return items


def holders(data: dict) -> list[dict]:
    ticker = str(data.get("ticker") or "")
    return [
        i
        for h in data.get("holders") or []
        if isinstance(h, dict)
        for i in _holding_items(str(h.get("manager") or ""), {**h, "ticker": ticker})
    ]


def options_activity(data: dict) -> list[dict]:
    """Every premium figure in the run (market totals, most active tickers, one ticker's activity)."""
    items: list = []

    def walk(node: Any, where: str) -> None:
        if isinstance(node, dict):
            name = node.get("symbol") or node.get("ticker") or node.get("underlying") or where
            for key, value in node.items():
                if "premium" in key and _number(value) is not None:
                    items.append(
                        _item(
                            abs(value),
                            "money",
                            f"{name} {key} (options activity {data.get('data_date')})",
                            r"权利金|premium|期权|options|call|put|看涨|看跌",
                        )
                    )
                elif isinstance(value, (dict, list)):
                    walk(value, name)
        elif isinstance(node, list):
            for child in node:
                walk(child, where)

    walk(data, "market")
    return items


_ODDS = r"概率|可能性|定价|押注|probabilit|odds|priced|chance|降息|加息|不变|维持|按兵不动|cut|hike|hold|unchanged"
_RATE = r"利率|区间|目标|基准|联邦基金|rate|range|target|fed funds"
_PATH = r"预期|累计|合计|共计|路径|年底|expected|cumulative|in total|path|by"


def fedwatch(data: dict) -> list[dict]:
    """Odds (percent), rates (percent) and moves (bp) the FedWatch tool returned."""
    items = []
    meeting = data.get("next_meeting_date")
    for key, value in (data.get("next_meeting_probabilities_pct") or {}).items():
        items.append(_item(value, "percent", f"FedWatch {meeting} {key} probability", _ODDS))
    current = data.get("current_target_pct") or {}
    for edge in ("lower", "upper"):
        items.append(_item(current.get(edge), "percent", f"FedWatch current target {edge}", _RATE))

    def outcomes(rows: list, when: str) -> None:
        for o in rows or []:
            span = f"{o.get('lower_bp')}-{o.get('upper_bp')} bp"
            items.append(
                _item(o.get("probability"), "percent", f"FedWatch {when} {span} probability", _ODDS)
            )
            items.append(
                _item(o.get("lower_pct"), "percent", f"FedWatch {when} {span} lower", _RATE)
            )
            items.append(
                _item(o.get("upper_pct"), "percent", f"FedWatch {when} {span} upper", _RATE)
            )
            items.append(
                _item(
                    o.get("change_bp"),
                    "bp",
                    f"FedWatch {when} {span} move from today",
                    _ODDS + "|" + _RATE,
                )
            )

    outcomes(data.get("next_meeting_outcomes"), str(meeting))
    for m in data.get("meeting_path") or []:
        when = m.get("meeting_date")
        items.append(
            _item(
                m.get("expected_rate_pct"),
                "percent",
                f"FedWatch {when} expected rate",
                _PATH + "|" + _RATE,
            )
        )
        items.append(
            _item(
                m.get("expected_change_bp"),
                "bp",
                f"FedWatch {when} expected change",
                _PATH + "|" + _ODDS,
            )
        )
        outcomes(m.get("outcomes"), str(when))
    return items


_FEAR_GREED = r"恐慌|恐惧|贪婪|指数|读数|分|fear|greed|index|score|reading"


def fear_greed(data: dict) -> list[dict]:
    """Every score the tool returned, and the changes it computed (index points)."""
    items = []
    for key in ("latest", "previous_reading", "one_week_ago", "one_month_ago"):
        point = data.get(key) or {}
        items.append(
            _item(point.get("score"), "points", f"Fear & Greed {point.get('date')}", _FEAR_GREED)
        )
    for key in ("change_vs_previous", "change_vs_one_week", "change_vs_one_month"):
        items.append(
            _item(
                data.get(key),
                "points",
                f"Fear & Greed {key}",
                _FEAR_GREED + r"|变化|上升|下降|升|降|change|up|down",
            )
        )
    for point in data.get("recent") or []:
        if isinstance(point, dict):
            items.append(
                _item(
                    point.get("score"), "points", f"Fear & Greed {point.get('date')}", _FEAR_GREED
                )
            )
    return items


_RISK_SCORE = r"风险|压力|评分|分|risk|stress|score"
_PERCENTILE = r"分位|百分位|percentile"


def market_risk(data: dict) -> list[dict]:
    """The stress score (today, the previous session, a week and a month earlier) in index points,
    and each index's 3-year percentile. VIX levels are bare numbers the answer check does not read."""
    score = data.get("score") or {}
    items = [
        _item(score.get("value"), "points", f"market risk score {data.get('as_of')}", _RISK_SCORE),
        _item(
            score.get("previous_value"),
            "points",
            f"market risk score {score.get('previous_date')}",
            _RISK_SCORE,
        ),
    ]
    for key in ("one_week_ago", "one_month_ago"):
        point = score.get(key) or {}
        items.append(
            _item(
                point.get("score"), "points", f"market risk score {point.get('date')}", _RISK_SCORE
            )
        )
    for event in data.get("recent_stage_changes") or []:
        if isinstance(event, dict):
            items.append(
                _item(
                    event.get("score"),
                    "points",
                    f"market risk score {event.get('date')}",
                    _RISK_SCORE,
                )
            )
    for metric in data.get("metrics") or []:
        if isinstance(metric, dict):
            name = str(metric.get("metric") or "")
            items.append(
                _item(
                    metric.get("percentile_3y"),
                    "percent",
                    f"{name} 3-year percentile",
                    _PERCENTILE + "|" + re.escape(name.split("_")[0].upper()),
                )
            )
    return items


_STANCE_WORDS = {
    "fear_panic": r"恐慌|fear|panic",
    "bearish": r"看空|看跌|悲观|bearish",
    "neutral": r"中性|中立|neutral",
    "mixed_cautious_buy": r"谨慎|cautious|mixed",
    "bullish": r"看多|看涨|乐观|bullish",
}
_SHARE = r"占比|比例|情绪|帖子|推文|笔记|share|sentiment|posts"


def _shares(counts: Any, label: str) -> list[dict]:
    if not isinstance(counts, dict):
        return []
    return [
        _item(
            value,
            "percent",
            f"{label} {stance} share",
            _STANCE_WORDS.get(stance, "") + "|" + _SHARE,
        )
        for stance, value in (counts.get("share_pct") or {}).items()
    ]


def social_sentiment(data: dict) -> list[dict]:
    """Stance shares (percent) per platform and day, as the tool computed them."""
    items = []
    for platform in data.get("platforms") or []:
        name = platform.get("platform")
        day = platform.get("day") or {}
        when = day.get("date_pt")
        items += _shares(day.get("sentiment_all_posts"), f"{name} {when}")
        items += _shares(day.get("sentiment_latest_window"), f"{name} {when} latest window")
        items += _shares(day.get("sentiment_comments"), f"{name} {when} comments")
        for row in platform.get("trend") or []:
            items += _shares(row.get("sentiment_all_posts"), f"{name} {row.get('date_pt')}")
    return items


_EPS = r"EPS|每股收益|盈利|earnings"
_REVENUE = r"营收|收入|revenue|sales"
_ESTIMATE = (
    r"预期|预估|估计|一致|分析师|consensus|estimate|analyst|forecast|surprise|超预期|不及预期"
)


def earnings_estimates(data: dict) -> list[dict]:
    """Consensus EPS (money), revenue (money), growth and past surprises (percent)."""
    symbol = str(data.get("symbol") or "")
    items = []
    for p in data.get("estimates") or []:
        label = f"{symbol} {p.get('label')} consensus"
        for key in ("eps_avg", "eps_low", "eps_high", "eps_year_ago"):
            items.append(_item(p.get(key), "money", f"{label} {key}", _EPS))
        for key in ("revenue_avg", "revenue_low", "revenue_high", "revenue_year_ago"):
            items.append(_item(p.get(key), "money", f"{label} {key}", _REVENUE))
        items.append(
            _item(
                p.get("eps_growth_pct"),
                "percent",
                f"{label} EPS growth",
                _EPS + "|增长|growth",
                signed=True,
            )
        )
        items.append(
            _item(
                p.get("revenue_growth_pct"),
                "percent",
                f"{label} revenue growth",
                _REVENUE + "|增长|growth",
                signed=True,
            )
        )
    for q in data.get("past_surprises") or []:
        label = f"{symbol} quarter {q.get('quarter')}"
        items.append(_item(q.get("eps_actual"), "money", f"{label} reported EPS", _EPS))
        items.append(
            _item(q.get("eps_estimate"), "money", f"{label} EPS estimate", _EPS + "|" + _ESTIMATE)
        )
        items.append(
            _item(q.get("surprise_pct"), "percent", f"{label} EPS surprise", _ESTIMATE, signed=True)
        )
    return items


def polymarket(data: dict) -> list[dict]:
    """Outcome probabilities (percent) of each market."""
    items = []
    for m in data.get("markets") or []:
        for o in m.get("outcomes_pct") or []:
            items.append(
                _item(
                    o.get("probability"),
                    "percent",
                    f"Polymarket {m.get('question')} {o.get('label')}",
                    r"概率|押注|赔率|定价|Polymarket|probabilit|odds|chance|priced|bet",
                )
            )
    return items


EXTRACTORS: dict[str, Callable[[dict], list]] = {
    "get_earnings_estimates": earnings_estimates,
    "get_polymarket_tech": polymarket,
    "get_fedwatch": fedwatch,
    "get_fear_greed": fear_greed,
    "get_market_risk": market_risk,
    "get_social_sentiment": social_sentiment,
    "get_macro_indicators": macro,
    "get_valuation": valuation,
    "get_superinvestor_portfolio": superinvestor,
    "get_institutional_holders": holders,
    "get_options_activity": options_activity,
}


def extract(name: str, data: dict) -> list[dict[str, Any]]:
    extractor = EXTRACTORS.get(name)
    return [i for i in extractor(data) if i] if extractor else []
