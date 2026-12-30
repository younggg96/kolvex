"""Which way a percentage went: "up 3%" against a figure that fell 3% is a wrong answer (no network)."""

import pytest

from app.agent import data_evidence
from app.agent.answer_check import _direction, check_answer

TRENDS = {
    "period": "ytd",
    "sp500": {"change_pct": 8.0},
    "ranked": [
        {"symbol": "XLE", "name_en": "Energy", "name_zh": "能源", "change_pct": 1.2},
        {
            "symbol": "XLP",
            "name_en": "Consumer staples",
            "name_zh": "必需品消费",
            "change_pct": -1.2,
        },
        {"symbol": "GC=F", "name_en": "Gold futures", "name_zh": "黄金期货", "change_pct": -17.99},
    ],
}


def verdict(text, name="get_market_trends", data=TRENDS):
    check = check_answer(text, [], [], data_evidence.extract(name, data))
    return [claim["status"] for claim in check["claims"]]


@pytest.mark.parametrize(
    "text",
    [
        "黄金期货今年上涨 17.99%。",
        "黄金期货今年涨幅为 **17.99%**。",
        "黄金期货 +17.99%",
        "Gold futures rose about 17.99% this year.",
        "Gold futures are up 18.0%.",
    ],
)
def test_the_wrong_direction_is_flagged(text):
    assert verdict(text) == ["mismatch"]


@pytest.mark.parametrize(
    "text",
    [
        "黄金期货今年下跌了约 17.99%。",
        "黄金期货跌 17.99%",
        "黄金期货跌幅 17.99%",
        "黄金期货涨跌幅 -17.99%",
        "| 黄金期货 | **-17.99%** |",
        "Gold futures fell 17.99%.",
        # No direction stated: the size alone is compared.
        "黄金期货今年的变动是 17.99%。",
        "黄金期货涨跌 17.99%",
    ],
)
def test_the_right_or_unstated_direction_matches(text):
    assert verdict(text) == ["matched"]


def test_same_size_moves_both_ways_are_not_confused():
    assert verdict("能源上涨 1.2%，必需品消费下跌 1.2%。") == ["matched", "matched"]


def test_another_subject_of_the_same_size_is_not_called_wrong():
    # The answer never names gold here, so the figure is only unverified.
    assert verdict("工资上涨 17.99%。") == ["unverified"]


@pytest.mark.parametrize(
    "text", ["$96.2 billion, up 106% year over year", "| Revenue (USD bn) | 96.2 | +106% |"]
)
def test_company_growth_is_flagged_without_the_words_revenue_growth(text):
    items = [
        {
            "value": -105.9,
            "kind": "percent",
            "source": "financials",
            "label": "NVDA revenue growth (Yahoo Finance)",
            "words": r"revenue growth",
        }
    ]
    check = check_answer(text, [], [], items)
    assert "mismatch" in [c["status"] for c in check["claims"] if c["text"] == "106%"]


def test_13f_changes_and_earnings_surprises_have_a_direction():
    holding = {"investor": "Buffett", "holdings": [{"ticker": "AAPL", "change_percent": -13.0}]}
    items = data_evidence._holding_items("Buffett", holding["holdings"][0])
    items = [item for item in items if item]

    def status(text):
        return check_answer(text, [], [], items)["claims"][0]["status"]

    assert status("AAPL 减持 13%。") == "matched"
    assert status("AAPL 增持 13%。") == "mismatch"
    surprise = {"symbol": "NVDA", "past_surprises": [{"quarter": "Q3", "surprise_pct": -4.2}]}
    assert verdict("EPS 不及预期 4.2%", "get_earnings_estimates", surprise) == ["matched"]
    assert verdict("EPS 超预期 4.2%", "get_earnings_estimates", surprise) == ["mismatch"]


@pytest.mark.parametrize(
    "before, way",
    [
        ("区间为 3%-", None),
        ("3 – ", None),
        ("下降至 ", None),
        ("drawdown ", None),
        ("market risk ", None),
        ("the group ", None),
        ("涨跌 ", None),
        ("(−", -1),
        ("decreased by about ", -1),
        ("an increase of ", 1),
    ],
)
def test_words_that_do_and_do_not_give_a_direction(before, way):
    assert _direction(before) == way
