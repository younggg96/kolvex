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
    # No digit before: "2022 年" is a calendar year, not the 2-year yield.
    "2y": r"(?<!\d)2\s*年|(?<!\d)2-year|two-year|(?<!\d)2Y",
    "10y": r"(?<!\d)10\s*年|(?<!\d)10-year|ten-year|(?<!\d)10Y",
    "30y": r"(?<!\d)30\s*年|(?<!\d)30-year|thirty-year|(?<!\d)30Y",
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
    if (
        "spread" in text
    ):  # Named "10Y − 2Y": a figure beside "10 年期" alone is that yield, not the spread.
        words = [_PCT_WORDS["spread"]]
    else:
        words = [w for key, w in _PCT_WORDS.items() if key in text]
    names = [str(indicator.get(k)) for k in ("name_zh", "name_en") if indicator.get(k)]
    return "|".join(words + [re.escape(n) for n in names]) or r"(?!)"


def macro(data: dict) -> list[dict]:
    """Percent readings, and the 10Y-2Y spread (in points) as both percent and bp."""
    items = []
    for ind in data.get("indicators") or []:
        # Units as economic_indicators.py writes them. Payrolls (thousands) have none the check reads.
        if not isinstance(ind, dict) or ind.get("unit") not in ("percent", "pp"):
            continue
        name, words = ind.get("name_en") or ind.get("id"), _macro_words(ind)
        readings = [
            (ind.get("value"), f"{name} {ind.get('period')} (macro)"),
            (ind.get("previous_value"), f"{name} {ind.get('previous_period')} (macro)"),
        ]
        for point in ind.get("recent") or []:
            value = point.get("value") if isinstance(point, dict) else point
            when = point.get("period") or point.get("date") if isinstance(point, dict) else ""
            readings.append((value, f"{name} {when} (macro history)"))
        for value, label in readings:
            items.append(_item(value, "percent", label, words))
            if ind["unit"] == "pp" and _number(value) is not None:
                items.append(_item(round(value * 100, 2), "bp", label, words))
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


def _named(row: dict, *keys: str) -> str:
    """The words that name a row: its ticker and its names in both languages."""
    names = [str(row[key]) for key in keys if row.get(key)]
    return "|".join(re.escape(name) for name in names) or r"(?!)"


def market_trends(data: dict) -> list[dict]:
    """Each instrument's move (percent), and the FRED rates with their moves (bp)."""
    period = data.get("period")
    items = [
        _item(
            (data.get("sp500") or {}).get("change_pct"),
            "percent",
            f"S&P 500 {period} change",
            r"标普|S&P|SPX",
            signed=True,
        )
    ]
    for row in data.get("ranked") or []:
        words = _named(row, "symbol", "name_en", "name_zh")
        label = f"{row.get('symbol')} {period} change"
        items.append(_item(row.get("change_pct"), "percent", label, words, signed=True))
    for row in data.get("rates") or []:
        words = _named(row, "symbol", "name_en", "name_zh")
        label = f"{row.get('name_en')} {row.get('date')}"
        items.append(_item(row.get("value_pct"), "percent", label, words))
        items.append(_item(row.get("change_bp"), "bp", f"{label} {period} change", words))
    return items


def market_heatmap(data: dict) -> list[dict]:
    """Moves (percent) of sectors, industries and stocks."""
    period = data.get("period")
    items = []
    for row in data.get("sectors") or []:
        zh, _, en = str(row.get("sector") or "").partition(" / ")
        words = _named({"zh": zh, "en": en}, "zh", "en")
        label = f"{en} sector {period} change"
        items.append(_item(row.get("change_pct"), "percent", label, words, signed=True))
    for key in ("strongest_industries", "weakest_industries", "industries"):
        for row in data.get(key) or []:
            if isinstance(row, dict):
                words = _named(row, "name", "name_zh")
                label = f"{row.get('name')} industry {period} change"
                items.append(_item(row.get("change_pct"), "percent", label, words, signed=True))
    for key in ("largest_stocks", "top_gainers", "top_losers", "stocks_by_market_cap"):
        for row in data.get(key) or []:
            words = _named(row, "symbol", "name")
            label = f"{row.get('symbol')} {period} change"
            items.append(_item(row.get("change_pct"), "percent", label, words, signed=True))
    return items


def fund_holdings(data: dict) -> list[dict]:
    """Weights (percent of fund assets)."""
    fund = data.get("symbol")
    items = [
        _item(
            row.get("weight_pct"),
            "percent",
            f"{fund} weight of {row.get('symbol') or row.get('name')}",
            _named(row, "symbol", "name"),
        )
        for row in data.get("top_holdings") or []
    ]
    total = data.get("top_holdings_total_pct")
    items.append(_item(total, "percent", f"{fund} top holdings total", r"合计|总计|前十|total|top"))
    return items


_BREADTH = r"均线|宽度|average|breadth|{days}\s*(?:日|天|-?day)"


def market_backdrop(data: dict) -> list[dict]:
    """Index pullback, breadth and AAII shares (percent), and the put/call ratios."""
    items = []
    for name, row in (data.get("indexes") or {}).items():
        items.append(
            _item(row.get("below_high_pct"), "percent", f"{name} from high", r"高点|回撤|high")
        )
        items.append(
            _item(
                row.get("vs_200_day_average_pct"),
                "percent",
                f"{name} vs 200-day average",
                r"200\s*(?:日|天|-?day)",
                signed=True,
            )
        )
    breadth = data.get("breadth") or {}
    for key in ("latest", "one_week_ago", "one_month_ago"):
        point = breadth.get(key) or {}
        for days in ("50", "200"):
            share = point.get(f"above_{days}_day_average") or {}
            label = f"stocks above {days}-day average {point.get('date')}"
            words = _BREADTH.replace("{days}", days)
            items.append(_item(share.get("pct"), "percent", label, words))
    put_call = data.get("put_call") or {}
    for key in ("latest", "previous", "one_month_ago"):
        point = put_call.get(key) or {}
        for ratio in ("total", "equity", "index_options", "etp"):
            label = f"Cboe {ratio} put/call {point.get('date')}"
            items.append(_item(point.get(ratio), "multiple", label, r"put\s*/\s*call|看跌"))
    aaii = data.get("aaii") or {}
    for key in ("latest", "previous", "four_weeks_ago", "one_year_average"):
        point = aaii.get(key) or {}
        for stance, words in (
            ("bullish", r"看多|看涨|bullish"),
            ("neutral", r"中性|neutral"),
            ("bearish", r"看空|看跌|bearish"),
        ):
            label = f"AAII {stance} {point.get('week_ending') or key}"
            items.append(_item(point.get(f"{stance}_pct"), "percent", label, words))
    return items


def cta_positioning(data: dict) -> list[dict]:
    """Model exposure, percentile, trigger distance and backtest figures (percent)."""
    items = []
    exposure = r"仓位|敞口|CTA|position|exposure"
    for name, row in (data.get("indexes") or {}).items():
        items.append(
            _item(row.get("position_pct"), "percent", f"CTA {name} {row.get('as_of')}", exposure)
        )
        for key in ("one_week_ago", "one_month_ago"):
            point = row.get(key) or {}
            label = f"CTA {name} {point.get('date')}"
            items.append(_item(point.get("position_pct"), "percent", label, exposure))
        items.append(
            _item(row.get("ten_year_percentile"), "percent", f"CTA {name} percentile", _PERCENTILE)
        )
        for trigger in row.get("trend_triggers") or []:
            days = trigger.get("moving_average_days")
            items.append(
                _item(
                    trigger.get("distance_from_close_pct"),
                    "percent",
                    f"CTA {name} {days}-day trigger distance",
                    r"触发|均线|trigger|average",
                )
            )
        backtest = row.get("ten_year_backtest") or {}
        for key in ("model_return_pct", "model_max_drawdown_pct", "index_return_pct"):
            items.append(
                _item(
                    backtest.get(key),
                    "percent",
                    f"CTA {name} {key}",
                    r"回测|回撤|backtest|drawdown",
                )
            )
    return items


EXTRACTORS: dict[str, Callable[[dict], list]] = {
    "get_market_trends": market_trends,
    "get_market_heatmap_summary": market_heatmap,
    "get_fund_holdings": fund_holdings,
    "get_market_backdrop": market_backdrop,
    "get_cta_positioning": cta_positioning,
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
