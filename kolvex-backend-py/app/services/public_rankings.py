"""Public, source-linked YouTube scorecards built with the existing adjusted bars."""

import re
from collections import defaultdict
from statistics import mean

from app.services import opinion_backtest as bt
from app.services.trade_os.universe import SECTOR_STOCKS

HORIZONS = (7, 30, 90)
SECTORS = {s: sector for sector, tickers in SECTOR_STOCKS.items() for s in tickers}
SECTORS.update(
    dict.fromkeys(
        "NVDA AAPL AMD MSFT AVGO MU ARM ASML AMAT LRCX PLTR CRM ADBE ORCL".split(), "tech_other"
    )
)
SECTORS.update(
    TSLA="autos", META="communication", GOOGL="communication", GOOG="communication", AMZN="consumer"
)


def best_group(rows, key):
    groups = defaultdict(list)
    for row in rows:
        if row[key]:
            groups[row[key]].append(row["hit"])
    eligible = [(mean(v), len(v), k) for k, v in groups.items() if len(v) >= 3]
    if eligible:
        rate, n, name = max(eligible)
        return dict(name=name, count=n, hits=round(rate * n))


def build_rankings(kept, prices, benchmark, minimum, flat):
    groups = {n: defaultdict(list) for n in HORIZONS}
    lookup = {symbol: {bar["date"]: bar for bar in bars} for symbol, bars in prices.items()}
    for row in kept:
        direction = bt.DIRECTIONS.get(row.get("sentiment"))
        published = bt.published_ny(row.get("video_published_at"))
        channel = row.get("channel_id")
        video = row.get("video_id")
        ticker = bt.price_symbol(row.get("ticker"))
        if (
            not direction
            or not published
            or not channel
            or not re.fullmatch(r"[\w-]{11}", video or "")
        ):
            continue
        start = bt.entry_index(benchmark, published)
        if start is None or published.date().isoformat() < benchmark[0]["date"]:
            continue
        bars = lookup.get(ticker, {})
        peak = None
        worst = 0.0
        for n, spy in enumerate(benchmark[start : start + max(HORIZONS)], 1):
            bar = bars.get(spy["date"])
            if not bar:
                break
            if n == 1:
                entry = peak = bar["open"]
            peak = max(peak, bar["close"])
            worst = min(worst, 100 * (bar["close"] / peak - 1))
            if n not in groups:
                continue
            move = round(100 * (bar["close"] / entry - 1), 4)
            market = 100 * (spy["close"] / benchmark[start]["open"] - 1)
            groups[n][channel].append(
                dict(
                    name=row.get("channel_title") or channel,
                    video=video,
                    ticker=ticker,
                    sector=SECTORS.get(ticker),
                    day=published.date().isoformat(),
                    direction=direction,
                    move=move,
                    hit=direction * move >= flat,
                    flat=abs(move) < flat,
                    excess=direction * (move - market),
                    drawdown=worst,
                )
            )
    result = {}
    for n, members in groups.items():
        board = []
        for channel, rows in members.items():
            if len(rows) < minimum:
                continue
            rows.sort(key=lambda r: r["day"], reverse=True)
            board.append(
                dict(
                    channel=channel,
                    name=rows[0]["name"],
                    count=len(rows),
                    hits=sum(r["hit"] for r in rows),
                    flat=sum(r["flat"] for r in rows),
                    bulls=sum(r["direction"] == 1 for r in rows),
                    excess=round(mean(r["excess"] for r in rows), 3),
                    drawdown=round(min(r["drawdown"] for r in rows), 3),
                    stock=best_group(rows, "ticker"),
                    sector=best_group(rows, "sector"),
                    examples=[
                        {
                            k: r[k]
                            for k in ("day", "ticker", "direction", "video", "move", "hit", "flat")
                        }
                        for r in rows[:10]
                    ],
                )
            )
        result[str(n)] = sorted(
            board, key=lambda r: (-r["hits"] / r["count"], -r["count"], r["channel"])
        )
    return result
