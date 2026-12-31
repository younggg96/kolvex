"""Read-only market snapshots and explicit, dated earnings events."""

import asyncio
from datetime import date, datetime, timedelta

from app.services.market_events import window
from app.services.opinion_backtest import published_ny
from app.services.public_research import change, number, outcome, positive, prices, read, sessions
from app.services.trade_os.trading_calendar import NEW_YORK, last_completed_session, session_close
from app.services.valuation.service import valuation_service
from app.services.x_content import XContentService
from app.services.yfinance.client import get_yfinance_service, report_session
from app.services.youtube_stock_opinions import YouTubeStockOpinionService


def calendar(db, now):
    start, end, today = window(now)
    events = []
    while True:
        batch = (
            db.table("market_events")
            .select("payload")
            .eq("status", "published")
            .eq("payload->>category", "earnings")
            .gte("event_date", str(start))
            .lt("event_date", str(end))
            .order("event_date")
            .order("id")
            .range(len(events), len(events) + 199)
            .execute()
            .data
        )
        events.extend(batch)
        if len(batch) < 200:
            break
    return dict(today=str(today), start_date=str(start), events=[r["payload"] for r in events])


def mentions(rows, day, side):
    latest = {}
    for row in rows:
        published = row.get("video_published_at")
        if not published or not row.get("channel_id"):
            continue
        stamp = published_ny(published)
        if not stamp or not 1 <= side * (stamp.date() - day).days <= 7:
            continue
        key = row["channel_id"]
        if key not in latest or stamp > latest[key][0]:
            latest[key] = (stamp, row)
    return [
        dict(
            name=r.get("channel_title") or k,
            stance=r["sentiment"],
            video=r.get("video_id"),
            day=str(stamp.astimezone(NEW_YORK).date()),
        )
        for k, (stamp, r) in latest.items()
    ]


def releases(earnings, bars, days, opinions, today):
    history = {}
    upcoming = []
    for row in earnings.get("earnings_dates", []):
        try:
            stamp = datetime.fromisoformat(row["date"].replace("Z", "+00:00"))
        except (KeyError, AttributeError, ValueError):
            continue
        if stamp.tzinfo:
            stamp = stamp.astimezone(NEW_YORK)
        day = stamp.date()
        # The one session that could react; without a time, the closes on either side of the day.
        session = report_session(stamp) if stamp.tzinfo else None
        eps = number(row.get("reported_eps"))
        if eps is None or day > today:
            if day >= today and eps is None:
                upcoming.append(day)
            continue
        before = max((d for d in days if d < day or (session == "post" and d == day)), default=None)
        after = min((d for d in days if d > day or (session == "pre" and d == day)), default=None)
        estimate = number(row.get("eps_estimate"))
        history[day] = dict(
            day=str(day),
            actual=eps,
            estimate=estimate,
            surprise=100 * (eps - estimate) / abs(estimate) if estimate else None,
            before=before,
            after=after,
            move=change(bars.get(before, {}).get("close"), bars.get(after, {}).get("close")),
            prior=mentions(opinions, day, -1) if opinions is not None else None,
            later=mentions(opinions, day, 1) if opinions is not None else None,
        )
    return [history[d] for d in sorted(history, reverse=True)], min(upcoming, default=None)


def revenue(rows):
    field = (
        "Total Revenue"
        if any(number(r.get("Total Revenue")) is not None for r in rows)
        else "Operating Revenue"
    )
    values = {}
    for row in rows:
        try:
            day = date.fromisoformat(row["period"][:10])
        except (KeyError, TypeError, ValueError):
            continue
        values[day] = number(row.get(field))
    result = []
    for day, amount in sorted(values.items(), reverse=True):
        if amount is None:
            continue
        prior = next((v for d, v in values.items() if 357 <= (day - d).days <= 373), None)
        result.append(
            dict(
                period=day,
                revenue=amount,
                operating=field == "Operating Revenue",
                yoy=change(prior, amount),
            )
        )
    return result


def known(db, ticker):
    return bool(
        db.table("youtube_stock_opinions").select("id").eq("ticker", ticker).limit(1).execute().data
        or db.table("trading_analyses")
        .select("id")
        .eq("ticker", ticker)
        .eq("status", "completed")
        .eq("is_published", True)
        .limit(1)
        .execute()
        .data
        or db.table("market_events")
        .select("id")
        .eq("status", "published")
        .eq("payload->>category", "earnings")
        .contains("payload", {"tickers": [ticker]})
        .limit(1)
        .execute()
        .data
    )


def historical_pe(ticker):
    _, pe = valuation_service.request(ticker)
    points = pe.get("points", [])
    series = [
        dict(day=p["date"], value=round(p["pe"], 2) if positive(p.get("pe")) else None)
        for p in points[::-21][:36]
    ][::-1]
    return dict(pe_series=series, pe_status="ready" if points else pe.get("status"))


def closing_price(bar, info, day, now):
    """Use the regular quote only when the final daily bar hasn't arrived yet."""
    close = positive(bar.get("close"))
    if close is not None:
        return close
    stamp = positive(info.get("regularMarketTime"))
    if not stamp or stamp > now.timestamp() or stamp < session_close(day).timestamp():
        return None
    if datetime.fromtimestamp(stamp, NEW_YORK).date() != day:
        return None
    return positive(info.get("regularMarketPrice"))


async def equity(db, ticker, now):
    today = now.astimezone(NEW_YORK).date()
    end = last_completed_session(now)
    days = sessions(end - timedelta(days=900), end)
    service = get_yfinance_service()
    symbol = ticker.replace(".", "-")

    def heat(n):
        return XContentService(db).ticker_heat(n, now)

    def opinions(t):
        return {"rows": YouTubeStockOpinionService(db).ticker_rows(t)}

    def schedule(t):
        return calendar(db, now)

    valuation_service.request(ticker)  # Start the SEC pilot while the other sources load.
    bars, info, earnings, statements, social, activity, events = await asyncio.gather(
        read(prices, ticker, days[0], end),
        read(service.get_info, symbol),
        read(service.get_earnings, symbol),
        read(service.get_income_statement, symbol, True),
        read(heat, 7),
        read(opinions, ticker),
        read(schedule, ticker),
    )
    rows = activity.get("rows")
    history, next_day = releases(earnings, bars, days, rows, today)
    announced = next(
        (
            e
            for e in events.get("events", [])
            if ticker in e["tickers"] and e["event_date"] >= str(today)
        ),
        None,
    )
    x = next((r for r in social.get("tickers", []) if r["ticker"] == ticker), None)
    current = closing_price(bars.get(end, {}), info, end, now)
    previous = positive(bars.get(days[-2], {}).get("close"))

    def counts(a, b):
        if rows is None:
            return None
        unique = {}
        for row in rows:
            when = row.get("opinion_date")
            if when and str(a) <= when <= str(b) and row.get("channel_id"):
                key = row["channel_id"]
                unique[key] = max(
                    unique.get(key, ("", "")),
                    (row.get("video_published_at") or when, row["sentiment"]),
                )
        return {s: sum(1 for _, v in unique.values() if v == s) for s in ("bullish", "bearish")} | {
            "total": len(unique)
        }

    return dict(
        as_of=end,
        price=current,
        currency=info.get("currency"),
        financial_currency=info.get("financialCurrency"),
        daily=change(previous, current),
        series=[
            dict(day=d, value=current if d == end else positive(bars.get(d, {}).get("close")))
            for d in days[-63:]
        ],
        pe=positive(info.get("trailingPE")),
        peg=positive(info.get("trailingPegRatio")),
        ps=positive(info.get("priceToSalesTrailing12Months")),
        **historical_pe(ticker),
        earnings=history,
        revenue=revenue(statements),
        next_event=announced,
        next_estimate=next_day,
        youtube=counts(today - timedelta(days=6), today),
        previous=counts(today - timedelta(days=13), today - timedelta(days=7)),
        x=x and dict(posts=x["posts"], previous=x["previous"]),
    )


async def comparison_context(db, report_id, now):
    def query():
        def published():
            return (
                db.table("trading_analyses")
                .select("id,ticker,published_at,final_decision")
                .eq("status", "completed")
                .eq("is_published", True)
            )

        rows = published().eq("id", report_id).limit(1).execute().data
        if not rows or not rows[0].get("published_at"):
            return None, None
        current = rows[0]
        prior = (
            published()
            .eq("ticker", current["ticker"])
            .lt("published_at", current["published_at"])
            .order("published_at", desc=True)
            .order("id", desc=True)
            .limit(1)
            .execute()
            .data
        )
        return current, prior[0] if prior else None

    current, prior = await asyncio.to_thread(query)
    if not prior:
        return None
    end = last_completed_session(now)
    start = date.fromisoformat(prior["published_at"][:10]) - timedelta(days=14)
    stamp = datetime.fromisoformat(current["published_at"].replace("Z", "+00:00")).astimezone(
        NEW_YORK
    )

    def activity(t):
        return dict(rows=YouTubeStockOpinionService(db).ticker_rows(t))

    bars, spy, opinions = await asyncio.gather(
        read(prices, prior["ticker"], start, end),
        read(prices, "SPY", start, end),
        read(activity, prior["ticker"]),
    )
    voices = mentions(opinions["rows"], stamp.date(), -1) if "rows" in opinions else None
    return dict(prior=outcome(prior, bars, spy, end), voices=voices, as_of=end)
