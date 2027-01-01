"""Why a stock moved: only dated articles count, and no article means no model call."""

import asyncio
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from app.services import move_reason as service

NY = ZoneInfo("America/New_York")


def at(day, hour, minute=0):
    return int(datetime(2026, 12, day, hour, minute, tzinfo=NY).timestamp())


def article(title, published):
    return {
        "title": title,
        "summary": "",
        "publisher": "Wire",
        "link": f"https://example.com/{title}",
        "publish_time": published,
    }


class Yahoo:
    def __init__(self, articles, change=-2.6123):
        self.articles, self.change = articles, change

    def get_quote(self, symbol):
        change = -0.9 if symbol == "^GSPC" else self.change
        return {"market_time": at(31, 16), "change_percent": change}

    def get_news(self, symbol, limit):
        return self.articles


class Model:
    """Returns the queued answers and keeps the prompts it was given."""

    def __init__(self, *answers):
        self.answers, self.prompts = list(answers), []

    def with_structured_output(self, schema, method):
        return self

    async def ainvoke(self, messages):
        self.prompts.append(messages)
        return service.Reason(**self.answers.pop(0))


@pytest.fixture
def world(monkeypatch):
    monkeypatch.setattr(service, "_cache", type(service._cache)())
    monkeypatch.setattr(service, "_choose_user_model", lambda model, keys: ("p", "m"))
    monkeypatch.setattr(service.fundamental_analysis_service, "_take_call", lambda user: None)
    monkeypatch.setattr(
        service,
        "get_market_heatmap",
        lambda: {
            "industries": [
                {
                    "name": "Semiconductors",
                    "stocks": [
                        {"symbol": "MU", "change_percent": -2.6},
                        {"symbol": "NVDA", "change_percent": -1.4},
                        {"symbol": "HALT", "change_percent": None},
                    ],
                }
            ]
        },
    )

    def use(*articles, **options):
        yahoo = Yahoo(list(articles), **options)
        monkeypatch.setattr(service, "get_yfinance_service", lambda: yahoo)

    return use


def explain(model, **options):
    return asyncio.run(
        service.explain(
            "mu", user_id="u", model_id="m", locale="en", user_api_keys={}, llm=model, **options
        )
    )


FOUND = {"found": True, "reason": "Memory demand is weakening.", "sources": [1]}


def test_only_news_since_the_previous_close_is_read(world):
    world(
        article("old", at(30, 15, 59)),
        article("after-close", at(30, 22, 56)),
        article("today", at(31, 9)),
        {**article("undated", 0), "publish_time": None},
    )
    context = service.load_context("MU")
    assert (context["session"], context["change_percent"]) == ("2026-12-31", -2.61)
    assert [(a["id"], a["title"]) for a in context["articles"]] == [
        (1, "after-close"),
        (2, "today"),
    ]
    assert context["industry_average_change_percent"] == -2.0
    assert context["peers"] == [{"symbol": "NVDA", "change_percent": -1.4}]


def test_a_reason_comes_with_its_articles(world):
    world(article("a", at(31, 9)), article("b", at(31, 10)))
    model = Model(FOUND)
    data = explain(model)
    assert (data["found"], data["reason"]) == (True, "Memory demand is weakening.")
    assert [source["title"] for source in data["sources"]] == ["a"]
    assert (data["sp500_change_percent"], data["articles_read"]) == (-0.9, 2)
    assert "example.com" not in model.prompts[0][1][1]
    # Asking again reuses the answer; asking for a new one does not.
    assert explain(model) == data
    model.answers.append({"found": False, "reason": "maybe profit-taking", "sources": []})
    again = explain(model, regenerate=True)
    assert (again["found"], again["reason"], again["sources"]) == (False, "", [])


def test_no_news_means_no_model_call(world):
    world(article("old", at(29, 9)))
    model = Model()
    data = explain(model)
    assert (data["found"], data["articles_read"], model.prompts) == (False, 0, [])


@pytest.mark.parametrize("sources", [[], [7], [1, 7]])
def test_a_reason_without_a_supplied_source_is_rejected(world, sources):
    world(article("a", at(31, 9)))
    bad = {**FOUND, "sources": sources}
    model = Model(bad, FOUND)
    assert explain(model)["found"]
    assert "rejected" in model.prompts[1][-1][1]
    with pytest.raises(service.Invalid):
        explain(Model(bad, bad), regenerate=True)


def test_no_quote_is_not_explained(world):
    world(article("a", at(31, 9)), change=None)
    with pytest.raises(service.DataUnavailable):
        explain(Model())
