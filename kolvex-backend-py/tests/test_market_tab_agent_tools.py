"""The chat tools behind the Markets page tabs: trends, heatmap, fund holdings, backdrop and CTA.

No network: Yahoo, FRED, Supabase and the CTA model are stubbed.
"""

import asyncio
import json
import re
import subprocess
import sys
from datetime import date, datetime
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch
from zoneinfo import ZoneInfo

import pytest
from langchain_core.messages import ToolMessage

from app.agent import data_evidence, tool_cache
from app.agent.answer_check import check_answer
from app.agent.data_gaps import data_gap
from app.agent.graphs.supervisor import AGENT_TOOL_NAMES, route_by_keywords
from app.agent.tools import get_tools_for_sources, market_trends_tools
from app.agent.tools.market_backdrop_tools import (
    backdrop_payload,
    cta_index_payload,
    get_cta_positioning,
    get_market_backdrop,
)
from app.agent.tools.market_trends_tools import (
    get_fund_holdings,
    get_market_heatmap_summary,
    get_market_trends,
    heatmap_payload,
)
from app.services import cta_monitor, market_trends
from app.services.market_heatmap import HeatmapUnavailable
from app.services.market_heatmap_periods import Bases
from app.services.market_risk import context

NEW_YORK = ZoneInfo("America/New_York")
WEB_BENCHMARKS = (
    Path(__file__).resolve().parents[2] / "kolvex-frontend-web-nextjs/lib/marketBenchmarks.ts"
)
NEW_TOOLS = {
    "get_market_trends",
    "get_market_heatmap_summary",
    "get_fund_holdings",
    "get_market_backdrop",
    "get_cta_positioning",
}


@pytest.fixture(autouse=True)
def _fresh_cache():
    tool_cache.clear()
    yield
    tool_cache.clear()


def _call(tool, args=None) -> dict:
    return json.loads(asyncio.run(tool.ainvoke(args or {})))


def _check(text: str, name: str, payload: dict) -> tuple[int, int]:
    result = check_answer(text, [], [], data_evidence.extract(name, payload))
    return result["matched"], result["mismatch"]


# --- trends ---------------------------------------------------------------------------------


def _stamp(day: int, hour: int = 15) -> int:
    return int(datetime(2026, 12, day, hour, tzinfo=NEW_YORK).timestamp())


def _quote(price, previous, day=29) -> dict:
    return {
        "current_price": price,
        "previous_close": previous,
        "change_percent": (price / previous - 1) * 100,
        "market_time": _stamp(day),
    }


def _yahoo(quotes: dict, history: list | None = None) -> MagicMock:
    service = MagicMock()
    service.get_multiple_quotes.side_effect = lambda symbols: {
        s: quotes.get(s, {"error": "Quote timed out"}) for s in symbols
    }
    service.get_history.return_value = history or []
    return service


def test_groups_match_the_web_page():
    if not WEB_BENCHMARKS.exists():
        pytest.skip("the Web project is not checked out")
    source = WEB_BENCHMARKS.read_text(encoding="utf-8")

    def symbols(name: str) -> list[str]:
        block = re.search(rf"export const {name}\b.*?= \[(.*?)\n\]", source, re.DOTALL).group(1)
        return re.findall(r'\bsymbol: "([^"]+)"', block)

    def ours(items) -> list[str]:
        return [item.symbol for item in items]

    assert ours(market_trends.GROUPS["indices"]) == symbols("BENCHMARKS")
    assert ours(market_trends.GROUPS["sectors"]) == symbols("SECTOR_ETFS")
    assert ours(market_trends.GROUPS["styles"]) == symbols("STYLE_ETFS")
    assert set(ours(market_trends.GROUPS["cross_assets"] + market_trends.RATES)) == set(
        symbols("DOLLAR_OIL_GOLD") + symbols("CROSS_ASSETS")
    )


def test_day_trends_are_ranked_beside_the_sp500_and_missing_ones_are_named():
    quotes = {"^GSPC": _quote(101, 100), "IWD": _quote(103, 100), "IWF": _quote(98, 100)}
    with patch.object(market_trends, "get_yfinance_service", return_value=_yahoo(quotes)):
        payload = _call(get_market_trends, {"group": "styles", "period": "1d"})
    assert [r["symbol"] for r in payload["ranked"]] == ["IWD", "IWF"]
    assert [r["vs_sp500_pp"] for r in payload["ranked"]] == [2.0, -3.0]
    assert payload["unavailable"] == ["Magnificent Seven", "S&P 500 equal weight", "High beta"]
    assert "gap" not in payload


def test_longer_periods_use_each_instruments_own_session_and_base_close():
    quotes = {
        "^GSPC": _quote(110, 109),
        "GC=F": _quote(90, 91, day=30),
        "^MOVE": _quote(120, 119),
        "BTC-USD": _quote(50, 49, day=30),
    }
    seen = []

    def bases(symbols, session):
        seen.append((session, sorted(symbols)))
        closes = {"^GSPC": 109, "GC=F": 91, "^MOVE": 119}
        found = {s: Bases(closes[s], {"ytd": ("2025-12-31", 100.0)}) for s in symbols}
        return found, True

    bitcoin = [{"date": "2025-12-31", "close": 100.0}, {"date": "2026-01-01", "close": 80.0}]
    with (
        patch.object(market_trends, "get_yfinance_service", return_value=_yahoo(quotes, bitcoin)),
        patch.object(market_trends, "read_bases", side_effect=bases),
        patch.object(market_trends, "period_start", return_value="2025-12-31"),
    ):
        result = market_trends.group_trends("cross_assets", "ytd")
    assert sorted(seen) == [("2026-12-29", ["^GSPC", "^MOVE"]), ("2026-12-30", ["GC=F"])]
    rows = {r["symbol"]: r for r in result["ranked"]}
    assert rows["GC=F"]["change_pct"] == -10 and rows["GC=F"]["vs_sp500_pp"] == -20
    # Bitcoin's bars are UTC days: the 31 December close, not the next one.
    assert rows["BTC-USD"]["change_pct"] == -50
    assert rows["BTC-USD"]["measured_from"] == "2025-12-31"
    assert rows["^MOVE"]["vs_sp500_pp"] is None
    assert "US dollar index (DXY)" in result["unavailable"]


def test_rates_move_in_basis_points_and_a_gap_has_no_base():
    history = [
        {"date": "2026-11-27", "value": 3.0},
        {"date": "2026-12-24", "value": 3.4},
        {"date": "2026-12-28", "value": 3.52},
    ]
    day = market_trends.rate_change(history, "1d")
    assert (day["change_bp"], day["measured_from"]) == (12.0, "2026-12-24")
    month = market_trends.rate_change(history, "1m")
    assert (month["change_bp"], month["measured_from"]) == (52.0, "2026-11-27")
    year = market_trends.rate_change(history, "1y")
    assert year["change_bp"] is None and year["value_pct"] == 3.52
    assert market_trends.rate_change([], "1d") is None


def test_a_failed_rate_series_is_named_and_the_rest_stays():
    async def observations(series):
        if series == "BAMLH0A0HYM2":
            raise RuntimeError("FRED down")
        return {"history": [{"date": "2026-12-28", "value": 5.0}]}

    with patch("app.api.routes.market_observations.daily_observations", observations):
        rows, failed = asyncio.run(market_trends.rate_trends("1d"))
    assert [r["symbol"] for r in rows] == ["DGS2", "DGS10"]
    assert failed == ["High-yield bond spread"]


def test_no_quotes_at_all_is_a_gap_not_a_flat_market():
    with patch.object(market_trends, "get_yfinance_service", return_value=_yahoo({})):
        payload = _call(get_market_trends, {"group": "sectors"})
    assert payload["gap"] == "unavailable" and payload["ranked"] == []


# --- heatmap --------------------------------------------------------------------------------


def _stock(symbol, change, cap, name=None) -> dict:
    return {
        "symbol": symbol,
        "name": name or f"{symbol} Inc.",
        "price": 10.0,
        "change_percent": change,
        "market_cap": cap,
    }


def _heatmap() -> dict:
    def industry(name, zh, sector, sector_zh, stocks):
        return {
            "key": name.lower(),
            "name": name,
            "name_zh": zh,
            "sector": sector,
            "sector_zh": sector_zh,
            "stocks": stocks,
        }

    return {
        "source": "Yahoo Finance",
        "period": "1d",
        "session_date": "2026-12-29",
        "start_date": None,
        "fetched_at": "2026-12-29T20:00:00+00:00",
        "stale": False,
        "partial": False,
        "industries": [
            industry(
                "Semiconductors",
                "半导体",
                "Technology",
                "科技",
                [
                    _stock("NVDA", 10.0, 330e9),
                    _stock("AMD", -50.0, 50e9),
                    _stock("HALT", None, 9e9),
                ],
            ),
            industry(
                "Internet Content",
                "互联网内容",
                "Communication Services",
                "通信服务",
                [
                    _stock("GOOGL", 0.004, 2000e9, "Alphabet Inc."),
                    _stock("GOOG", -1.0, 1990e9, "Alphabet Inc."),
                ],
            ),
        ],
    }


def test_heatmap_counts_and_market_value_moves():
    payload = heatmap_payload(_heatmap())
    # Same counting as the page: under 0.005% is flat, a halted stock is not counted.
    assert payload["stocks"] == {"up": 1, "down": 2, "flat": 1, "no_move_available": 1}
    chips = next(i for i in payload["strongest_industries"] if i["name"] == "Semiconductors")
    # 330 + 50 today against 300 + 100 before.
    assert chips["change_pct"] == -5.0
    assert [s["symbol"] for s in payload["largest_stocks"]] == ["GOOGL", "NVDA", "AMD", "HALT"]
    assert [s["symbol"] for s in payload["top_gainers"]] == ["NVDA", "GOOGL"]
    assert payload["top_losers"][0]["symbol"] == "AMD"


@pytest.mark.parametrize("query", ["半导体", "semiconductors", "semi", "科技", "Technology"])
def test_heatmap_finds_an_industry_or_sector_in_either_language(query):
    payload = heatmap_payload(_heatmap(), query)
    assert [i["name"] for i in payload["industries"]] == ["Semiconductors"]
    assert [s["symbol"] for s in payload["stocks_by_market_cap"]] == ["NVDA", "AMD", "HALT"]


def test_heatmap_failures_and_unknown_industry():
    with patch.object(
        market_trends_tools, "get_market_heatmap", side_effect=HeatmapUnavailable("busy")
    ):
        assert _call(get_market_heatmap_summary)["gap"] == "unavailable"
    unknown = heatmap_payload(_heatmap(), "火星")
    message = ToolMessage(
        content=json.dumps(unknown), name="get_market_heatmap_summary", tool_call_id="1"
    )
    assert data_gap(message)["kind"] == "no_data"
    assert "半导体 / Semiconductors" in unknown["industries"]
    assert data_evidence.extract("get_market_heatmap_summary", unknown) == []


# --- fund holdings --------------------------------------------------------------------------


def test_fund_holdings_weights_and_failures():
    service = MagicMock()
    service.get_fund_holdings.return_value = {
        "symbol": "SOXX",
        "holdings": [
            {"symbol": "AMD", "name": "AMD", "weight": 0.0889},
            {"symbol": "NVDA", "name": "NVIDIA", "weight": 0.0676},
        ],
    }
    with patch.object(market_trends_tools, "get_yfinance_service", return_value=service):
        payload = _call(get_fund_holdings, {"symbol": "$soxx"})
        assert [h["weight_pct"] for h in payload["top_holdings"]] == [8.89, 6.76]
        assert payload["top_holdings_total_pct"] == 15.65
        service.get_fund_holdings.return_value = {"symbol": "TLT", "holdings": []}
        assert _call(get_fund_holdings, {"symbol": "TLT"})["error"].startswith("no ")
        service.get_fund_holdings.side_effect = RuntimeError("Yahoo down")
        assert _call(get_fund_holdings, {"symbol": "XLK"})["gap"] == "unavailable"
        assert "must look like" in _call(get_fund_holdings, {"symbol": "not a fund"})["error"]


# --- backdrop -------------------------------------------------------------------------------


def _backdrop() -> dict:
    index = {
        "date": "2026-12-29",
        "close": 7393.4,
        "high": 7818.93,
        "high_date": "2026-10-06",
        "drawdown": -5.44,
        "average_distance": -0.07,
        "rsi": 55.0,
        "history": [["2026-12-29", 7393.4, 7398.6]],
    }
    ratios = {"equity": 0.6, "index_options": 1.1, "etp": 1.2}
    return {
        "indexes": {"SPX": index},
        "breadth": {
            "date": "2026-12-29",
            "universe": 900,
            "history": [["2026-12-22", [400, 900], [450, 900]]]
            + [["2026-12-29", [455, 900], [476, 890]]] * 5,
        },
        "put_call": [
            {"date": "2026-12-28", "total": 0.91, **ratios},
            {"date": "2026-12-29", "total": 0.87, **ratios},
        ],
        "aaii": [
            {"date": "2026-12-17", "bullish": 40.0, "neutral": 30.0, "bearish": 30.0},
            {"date": "2026-12-24", "bullish": 35.5, "neutral": 24.3, "bearish": 40.2},
        ],
    }


def test_backdrop_reports_each_reading_with_its_date():
    payload = backdrop_payload(_backdrop(), date(2026, 12, 30))
    assert payload["indexes"]["S&P 500"]["below_high_pct"] == -5.44
    assert payload["breadth"]["latest"]["above_200_day_average"]["pct"] == 53.5
    assert payload["breadth"]["one_week_ago"]["date"] == "2026-12-22"
    assert payload["breadth"]["one_month_ago"] is None
    assert payload["put_call"]["latest"]["total"] == 0.87
    assert payload["aaii"]["latest"]["bull_bear_spread_pp"] == -4.7
    # A year's average needs a year of weeks.
    assert payload["aaii"]["one_year_average"] is None
    assert not payload["aaii"]["stale"] and not payload["put_call"]["stale"]
    assert payload["unavailable"] == []


def test_backdrop_marks_old_and_missing_parts():
    data = {**_backdrop(), "breadth": None}
    payload = backdrop_payload(data, date(2027, 1, 20))
    assert payload["aaii"]["stale"] and payload["put_call"]["stale"]
    assert payload["unavailable"] == ["breadth"] and "breadth" not in payload
    nothing = dict.fromkeys(("indexes", "breadth", "put_call", "aaii"))
    with patch.object(context, "load", AsyncMock(return_value=nothing)):
        assert _call(get_market_backdrop)["gap"] == "unavailable"


# --- CTA ------------------------------------------------------------------------------------


def _cta() -> dict:
    days = [f"2026-12-{day:02d}" for day in range(1, 11)]
    return {
        "date": "2026-12-10",
        "close": 7393.4,
        "position": 8.64,
        "change": -8.46,
        "percentile": 25.3,
        "triggers": [{"days": 20, "level": 7241.78, "distance": -2.05, "trend": 1}],
        "scenarios": [{"move": -5, "week": -81.0, "month": -108.6}],
        "history": [{"date": d, "close": 1.0, "position": float(i)} for i, d in enumerate(days)],
        "backtest": {
            "start": "2016-12-10",
            "returnPct": 28.0,
            "drawdown": -16.1,
            "benchmark": 228.4,
        },
    }


def test_cta_payload_and_partial_failure():
    row = cta_index_payload(_cta())
    assert row["position_pct"] == 8.6 and row["change_vs_previous_session_pp"] == -8.5
    assert row["one_week_ago"] == {"date": "2026-12-05", "position_pct": 4.0}
    assert row["one_month_ago"] is None
    assert row["trend_triggers"][0]["close_is"] == "above"

    async def load(symbol):
        return _cta() if symbol == "SPX" else None

    with patch.object(cta_monitor, "load", load):
        payload = _call(get_cta_positioning)
        assert list(payload["indexes"]) == ["S&P 500"]
        assert payload["unavailable"] == ["Nasdaq-100", "Russell 2000"]
        assert _call(get_cta_positioning, {"index": "NDX"})["gap"] == "unavailable"


# --- number check, registration and routing -------------------------------------------------


def test_figures_are_checked_in_answers():
    cta = {"indexes": {"S&P 500": cta_index_payload(_cta())}}
    assert _check("CTA 模型仓位为 8.6%。", "get_cta_positioning", cta) == (1, 0)
    assert _check("CTA 模型仓位为 9.6%。", "get_cta_positioning", cta) == (0, 1)
    backdrop = backdrop_payload(_backdrop(), date(2026, 12, 30))
    assert _check("AAII 看多 35.5%，看空 40.2%。", "get_market_backdrop", backdrop) == (2, 0)
    assert _check("put/call ratio 为 0.87。", "get_market_backdrop", backdrop) == (1, 0)
    heatmap = heatmap_payload(_heatmap())
    assert _check("半导体行业下跌 5%。", "get_market_heatmap_summary", heatmap) == (1, 0)
    trends = {
        "period": "ytd",
        "ranked": [{"symbol": "GC=F", "name_zh": "黄金期货", "change_pct": -17.99}],
        "rates": [{"name_zh": "垃圾债利差", "value_pct": 3.52, "change_bp": 71.0}],
    }
    text = "黄金期货今年下跌 17.99%；垃圾债利差 3.52%，走阔 71 个基点。"
    assert _check(text, "get_market_trends", trends) == (3, 0)


@pytest.mark.parametrize(
    "module", ["app.services.technical_analysis", "app.agent", "app.services.cta_monitor"]
)
def test_no_circular_import_whichever_module_loads_first(module):
    run = subprocess.run([sys.executable, "-c", f"import {module}"], capture_output=True, text=True)
    assert run.returncode == 0, run.stderr[-800:]


def test_tools_are_registered_and_follow_the_skill_switches():
    assert NEW_TOOLS <= {t.name for t in get_tools_for_sources([], "user-1")}
    market = {t.name for t in get_tools_for_sources([], "user-1", skills=["market"])}
    assert NEW_TOOLS & market == {
        "get_market_trends",
        "get_market_heatmap_summary",
        "get_fund_holdings",
    }
    assert NEW_TOOLS <= AGENT_TOOL_NAMES["buzz"]
    assert NEW_TOOLS & AGENT_TOOL_NAMES["macro"] == {
        "get_market_trends",
        "get_market_backdrop",
        "get_cta_positioning",
    }


@pytest.mark.parametrize(
    "question, agent",
    [
        ("CTA 现在仓位多少", "macro"),
        ("看CTA会不会减仓", "macro"),
        ("黄金和标普今年谁涨得多", "macro"),
        ("垃圾债利差走阔了吗", "macro"),
        ("AAII 看多比例", "buzz"),
        ("今天哪些板块涨得最好", "buzz"),
        ("给我看热力图", "buzz"),
        ("现在市场宽度怎么样", "buzz"),
    ],
)
def test_market_tab_questions_reach_an_agent_with_the_tool(question, agent):
    assert route_by_keywords(question) == agent


@pytest.mark.parametrize("question", ["NVDA 出现黄金交叉了吗", "NVDA 属于哪个板块"])
def test_chart_terms_and_company_facts_are_not_market_questions(question):
    assert route_by_keywords(question) not in ("macro", "buzz")
