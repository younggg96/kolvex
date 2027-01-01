"""
市场数据 API 路由
基于 yfinance 提供股票市场行情、基本面、交易持仓、分析师与新闻数据
"""

import asyncio
import logging
from datetime import datetime, timezone
from enum import Enum
from typing import Any, List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, Field

from app.api.dependencies.auth import get_current_user_id
from app.core.supabase import get_supabase_service
from app.schemas.earnings_calendar import EarningsCalendarResponse
from app.schemas.market_heatmap import MarketHeatmapResponse
from app.services import earnings_calendar
from app.services.market_heatmap import HeatmapGroup, HeatmapUnavailable, get_market_heatmap
from app.services.market_heatmap_periods import HeatmapPeriod
from app.services.market_performance import TooManySymbolsError, get_stock_performance
from app.services.market_sparklines import TooManySymbolsError as SparklineTooManySymbols
from app.services.market_sparklines import get_sparklines
from app.services.stock_analysis_history import StockAnalysisHistory
from app.services.stock_chart_jobs import StockChartJobs
from app.services.stock_discovery import DiscoveryUnavailable, get_stock_discovery
from app.services.technical_analysis import AiNotConfigured, analyze_chart
from app.services.technical_focus import TechnicalFocus
from app.services.user_api_keys_service import UserApiKeysService, get_user_api_keys_service
from app.services.yfinance.client import HistoryRateLimited, get_yfinance_service
from app.services.yfinance.overview_metrics import get_overview_metrics
from app.services.yfinance.valuation_metrics import TooManySymbolsError as ValuationTooManySymbols
from app.services.yfinance.valuation_metrics import get_valuations
from supabase import Client

logger = logging.getLogger(__name__)


router = APIRouter(prefix="/market", tags=["Market Data"])


# ============================================================
# 枚举类型
# ============================================================


class HistoryPeriod(str, Enum):
    """历史数据时间范围"""

    ONE_DAY = "1d"
    FIVE_DAYS = "5d"
    ONE_MONTH = "1mo"
    THREE_MONTHS = "3mo"
    SIX_MONTHS = "6mo"
    ONE_YEAR = "1y"
    TWO_YEARS = "2y"
    FIVE_YEARS = "5y"
    TEN_YEARS = "10y"
    YTD = "ytd"
    MAX = "max"


class HistoryInterval(str, Enum):
    """K线间隔"""

    ONE_MIN = "1m"
    TWO_MIN = "2m"
    FIVE_MIN = "5m"
    FIFTEEN_MIN = "15m"
    THIRTY_MIN = "30m"
    SIXTY_MIN = "60m"
    NINETY_MIN = "90m"
    ONE_HOUR = "1h"
    FOUR_HOURS = "4h"
    ONE_DAY = "1d"
    FIVE_DAYS = "5d"
    ONE_WEEK = "1wk"
    ONE_MONTH = "1mo"
    THREE_MONTHS = "3mo"


# ============================================================
# Pydantic 模型 - 市场行情
# ============================================================


class QuoteResponse(BaseModel):
    """实时报价响应"""

    symbol: str
    name: Optional[str] = None
    exchange: Optional[str] = None
    currency: Optional[str] = None
    # 价格
    current_price: Optional[float] = None
    previous_close: Optional[float] = None
    open: Optional[float] = None
    day_high: Optional[float] = None
    day_low: Optional[float] = None
    fifty_two_week_high: Optional[float] = None
    fifty_two_week_low: Optional[float] = None
    # 涨跌
    change: Optional[float] = None
    change_percent: Optional[float] = None
    # 成交量
    volume: Optional[int] = None
    avg_volume: Optional[int] = None
    avg_volume_10day: Optional[int] = None
    # 市值
    market_cap: Optional[int] = None
    # 盘前盘后
    market_time: Optional[int] = None
    market_state: Optional[str] = None
    quote_source: Optional[str] = None
    exchange_timezone_name: Optional[str] = None
    pre_market_price: Optional[float] = None
    pre_market_time: Optional[int] = None
    pre_market_change: Optional[float] = None
    pre_market_change_percent: Optional[float] = None
    post_market_price: Optional[float] = None
    post_market_time: Optional[int] = None
    post_market_change: Optional[float] = None
    post_market_change_percent: Optional[float] = None
    overnight_market_price: Optional[float] = None
    overnight_market_time: Optional[int] = None
    overnight_market_source: Optional[str] = None
    overnight_market_delay_minutes: Optional[int] = None


class HistoryDataPoint(BaseModel):
    """历史数据点"""

    date: str
    open: Optional[float] = None
    high: Optional[float] = None
    low: Optional[float] = None
    close: Optional[float] = None
    volume: Optional[int] = None
    dividends: Optional[float] = None
    stock_splits: Optional[float] = None
    source: Optional[str] = None
    session: Optional[str] = None


class HistoryResponse(BaseModel):
    """历史数据响应"""

    symbol: str
    period: str
    interval: str
    data: List[HistoryDataPoint]
    count: int


# ============================================================
# Pydantic 模型 - 基本面数据
# ============================================================


class CompanyInfoResponse(BaseModel):
    """公司信息响应"""

    symbol: str
    name: Optional[str] = None
    long_name: Optional[str] = None
    sector: Optional[str] = None
    industry: Optional[str] = None
    country: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    address: Optional[str] = None
    zip: Optional[str] = None
    phone: Optional[str] = None
    website: Optional[str] = None
    employees: Optional[int] = None
    business_summary: Optional[str] = None


class FinancialsResponse(BaseModel):
    """财务指标响应"""

    symbol: str
    # 估值
    pe_ratio: Optional[float] = None
    forward_pe: Optional[float] = None
    peg_ratio: Optional[float] = None
    price_to_book: Optional[float] = None
    price_to_sales: Optional[float] = None
    enterprise_value: Optional[int] = None
    ev_to_revenue: Optional[float] = None
    ev_to_ebitda: Optional[float] = None
    # 盈利
    profit_margins: Optional[float] = None
    operating_margins: Optional[float] = None
    gross_margins: Optional[float] = None
    return_on_assets: Optional[float] = None
    return_on_equity: Optional[float] = None
    # 收入
    total_revenue: Optional[int] = None
    revenue_per_share: Optional[float] = None
    revenue_growth: Optional[float] = None
    earnings_growth: Optional[float] = None
    # 每股数据
    eps_trailing: Optional[float] = None
    eps_forward: Optional[float] = None
    book_value: Optional[float] = None
    # 资产负债
    total_cash: Optional[int] = None
    total_debt: Optional[int] = None
    debt_to_equity: Optional[float] = None
    current_ratio: Optional[float] = None
    # 现金流
    free_cash_flow: Optional[int] = None
    operating_cash_flow: Optional[int] = None


class DividendHistory(BaseModel):
    """股息历史"""

    date: str
    amount: float


class DividendsResponse(BaseModel):
    """股息信息响应"""

    symbol: str
    dividend_rate: Optional[float] = None
    dividend_yield: Optional[float] = None
    trailing_annual_dividend_rate: Optional[float] = None
    trailing_annual_dividend_yield: Optional[float] = None
    five_year_avg_dividend_yield: Optional[float] = None
    payout_ratio: Optional[float] = None
    ex_dividend_date: Optional[int] = None
    last_dividend_date: Optional[int] = None
    last_dividend_value: Optional[float] = None
    history: List[DividendHistory] = []


# ============================================================
# Pydantic 模型 - 交易与持仓
# ============================================================


class OptionContract(BaseModel):
    """期权合约"""

    contract_symbol: Optional[str] = None
    strike: Optional[float] = None
    last_price: Optional[float] = None
    bid: Optional[float] = None
    ask: Optional[float] = None
    change: Optional[float] = None
    percent_change: Optional[float] = None
    volume: Optional[int] = None
    open_interest: Optional[int] = None
    implied_volatility: Optional[float] = None
    in_the_money: Optional[bool] = None


class OptionsChain(BaseModel):
    """期权链"""

    expiration: str
    calls: List[OptionContract] = []
    puts: List[OptionContract] = []


class OptionsResponse(BaseModel):
    """期权数据响应"""

    symbol: str
    expirations: List[str] = []
    options_chain: Optional[OptionsChain] = None
    error: Optional[str] = None


class InstitutionalHolder(BaseModel):
    """机构持有人"""

    holder: Optional[str] = None
    shares: Optional[int] = None
    date_reported: Optional[str] = None
    percent_out: Optional[float] = None
    value: Optional[int] = None


class MajorHolder(BaseModel):
    """主要持有人"""

    value: Optional[str] = None
    description: Optional[str] = None


class InsiderTransaction(BaseModel):
    """内部人交易"""

    insider: Optional[str] = None
    relation: Optional[str] = None
    shares: Optional[int] = None
    transaction: Optional[str] = None
    start_date: Optional[str] = None
    value: Optional[int] = None


class HoldersResponse(BaseModel):
    """持仓数据响应"""

    symbol: str
    held_percent_insiders: Optional[float] = None
    held_percent_institutions: Optional[float] = None
    float_shares: Optional[int] = None
    shares_outstanding: Optional[int] = None
    shares_short: Optional[int] = None
    short_ratio: Optional[float] = None
    short_percent_of_float: Optional[float] = None
    shares_short_prior_month: Optional[int] = None
    institutional_holders: List[InstitutionalHolder] = []
    major_holders: List[MajorHolder] = []
    insider_transactions: List[InsiderTransaction] = []


# ============================================================
# Pydantic 模型 - 分析师与新闻
# ============================================================


class AnalystRecommendation(BaseModel):
    """分析师评级"""

    date: Optional[str] = None
    firm: Optional[str] = None
    to_grade: Optional[str] = None
    from_grade: Optional[str] = None
    action: Optional[str] = None


class RecommendationSummary(BaseModel):
    """评级摘要"""

    period: Optional[str] = None
    strong_buy: Optional[int] = None
    buy: Optional[int] = None
    hold: Optional[int] = None
    sell: Optional[int] = None
    strong_sell: Optional[int] = None


class AnalystResponse(BaseModel):
    """分析师数据响应"""

    symbol: str
    recommendation_key: Optional[str] = None
    recommendation_mean: Optional[float] = None
    number_of_analyst_opinions: Optional[int] = None
    target_mean_price: Optional[float] = None
    target_high_price: Optional[float] = None
    target_low_price: Optional[float] = None
    target_median_price: Optional[float] = None
    current_price: Optional[float] = None
    recommendations: List[AnalystRecommendation] = []
    recommendations_summary: List[RecommendationSummary] = []


class EarningsHistory(BaseModel):
    """盈利历史"""

    quarter: Optional[str] = None
    eps_actual: Optional[float] = None
    eps_estimate: Optional[float] = None
    surprise_percent: Optional[float] = None


class EarningsDate(BaseModel):
    """盈利日期"""

    date: Optional[str] = None
    eps_estimate: Optional[float] = None
    reported_eps: Optional[float] = None
    surprise_percent: Optional[float] = None


class EarningsResponse(BaseModel):
    """盈利数据响应"""

    symbol: str
    earnings_date: Optional[Any] = None
    earnings_quarterly_growth: Optional[float] = None
    revenue_quarterly_growth: Optional[float] = None
    earnings_history: List[EarningsHistory] = []
    earnings_dates: List[EarningsDate] = []


class ReportDate(BaseModel):
    """一次财报（日期为纽约时间）"""

    date: str
    session: Optional[Literal["pre", "post"]] = None
    eps_estimate: Optional[float] = None
    reported_eps: Optional[float] = None
    surprise_percent: Optional[float] = None


class RatingChange(BaseModel):
    """一次评级上调或下调"""

    date: str
    action: Literal["up", "down"]
    firm: str
    from_grade: Optional[str] = None
    to_grade: Optional[str] = None


class ChartEventsResponse(BaseModel):
    """K 线图上的财报日和评级变动；某一项为 null 表示读取失败，空列表表示没有"""

    symbol: str
    earnings: Optional[List[ReportDate]] = None
    ratings: Optional[List[RatingChange]] = None


class NewsItem(BaseModel):
    """新闻条目"""

    uuid: Optional[str] = None
    title: Optional[str] = None
    summary: Optional[str] = None
    publisher: Optional[str] = None
    link: Optional[str] = None
    publish_time: Optional[int] = None
    type: Optional[str] = None
    thumbnail: Optional[str] = None
    related_tickers: List[str] = []


class NewsResponse(BaseModel):
    """新闻响应"""

    symbol: str
    news: List[NewsItem]
    count: int


@router.get("/news/{symbol}", response_model=NewsResponse, summary="获取股票最新新闻")
async def get_stock_news(symbol: str = Path(..., description="股票代码")):
    try:
        items = await asyncio.to_thread(get_yfinance_service().get_news, symbol)
        return NewsResponse(
            symbol=symbol.upper(), news=[NewsItem(**item) for item in items], count=len(items)
        )
    except Exception as error:
        logger.exception("Failed to fetch news for %s", symbol)
        raise HTTPException(status_code=502, detail="News unavailable") from error


# ============================================================
# API 路由 - 市场行情
# ============================================================


@router.get(
    "/quote/{symbol}",
    response_model=QuoteResponse,
    summary="获取实时报价",
    description="获取股票的实时报价信息，包含当前价格、涨跌幅、成交量、市值等",
)
def get_quote(symbol: str = Path(..., description="股票代码 (如 AAPL, NVDA, TSLA)")):
    """获取股票实时报价"""
    try:
        service = get_yfinance_service()
        data = service.get_quote(symbol)
        return QuoteResponse(**data)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取报价失败: {str(e)}")


@router.post("/quotes", summary="批量获取报价", description="批量获取多个股票的实时报价")
def get_multiple_quotes(symbols: List[str] = Query(..., description="股票代码列表")):
    """批量获取股票报价"""
    try:
        service = get_yfinance_service()
        return service.get_multiple_quotes(symbols)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"批量获取报价失败: {str(e)}")


@router.get("/search", summary="按代码或公司名搜索股票")
async def search_stocks(q: str = Query(..., min_length=1, max_length=50)):
    from app.services.finnhub import get_finnhub_client

    try:
        return {"results": await get_finnhub_client().search_symbols(q.strip())}
    except Exception as error:
        logger.exception("Stock search failed")
        raise HTTPException(status_code=503, detail="Stock search unavailable") from error


@router.get("/discovery", summary="股票发现：今日异动与放量活跃")
def get_market_discovery():
    try:
        return get_stock_discovery()
    except DiscoveryUnavailable as error:
        raise HTTPException(status_code=503, detail="Stock discovery unavailable") from error


@router.get(
    "/heatmap",
    response_model=MarketHeatmapResponse,
    summary="美股热力图：按行业分组的大市值股票，或按主题分组的股票涨跌",
)
def get_heatmap(
    period: HeatmapPeriod = Query("1d", description="涨跌幅区间：1d、1w、1m、3m、ytd、1y"),
    group: HeatmapGroup = Query("industry", description="分组：industry 按行业，theme 按主题"),
):
    try:
        return get_market_heatmap(period, group)
    except HeatmapUnavailable as error:
        raise HTTPException(status_code=503, detail="Market heatmap unavailable") from error


@router.get(
    "/earnings-calendar",
    response_model=EarningsCalendarResponse,
    summary="未来四周的财报日程，附近 30 天博主观点人数",
)
def get_earnings_calendar(db: Client = Depends(get_supabase_service)):
    try:
        return earnings_calendar.upcoming(db, datetime.now(timezone.utc))
    except HeatmapUnavailable as error:
        raise HTTPException(status_code=503, detail="Earnings calendar unavailable") from error


@router.get(
    "/performance",
    summary="批量获取近期涨跌表现",
    description="批量返回最近 1 个交易日、5 个交易日和 1 个月的价格涨跌幅，用于股票目录对比博主情绪与真实走势；最多 80 个代码",
)
async def get_market_performance(
    symbols: List[str] = Query(..., description="股票代码，支持逗号分隔或重复参数"),
):
    """批量获取近期涨跌表现（yfinance 为阻塞调用，放到线程池执行）"""
    try:
        return await asyncio.to_thread(get_stock_performance, symbols)
    except TooManySymbolsError:
        raise HTTPException(status_code=400, detail="Too many symbols (max 80)")
    except Exception as error:
        logger.exception("Failed to compute market performance")
        raise HTTPException(status_code=502, detail="Market performance unavailable") from error


def _history_rate_limit_response(error: HistoryRateLimited) -> HTTPException:
    return HTTPException(
        status_code=429,
        detail="market_history_rate_limited",
        headers={"Retry-After": str(error.retry_after), "Cache-Control": "no-store"},
    )


@router.get(
    "/history/{symbol}",
    response_model=HistoryResponse,
    summary="获取历史行情",
    description="获取股票的历史K线数据",
)
def get_history(
    symbol: str = Path(..., description="股票代码"),
    period: HistoryPeriod = Query(HistoryPeriod.ONE_MONTH, description="时间范围"),
    interval: HistoryInterval = Query(HistoryInterval.ONE_DAY, description="K线间隔"),
    start: Optional[str] = Query(None, description="开始日期 (YYYY-MM-DD)"),
    end: Optional[str] = Query(None, description="结束日期 (YYYY-MM-DD)"),
    prepost: bool = Query(False, description="日内 K 线是否包含盘前、盘后和可用的夜盘"),
):
    """获取历史行情数据"""
    try:
        service = get_yfinance_service()
        data = service.get_history(
            symbol,
            period=period.value,
            interval=interval.value,
            start=start,
            end=end,
            prepost=prepost,
        )
        return HistoryResponse(
            symbol=symbol.upper(),
            period=period.value,
            interval=interval.value,
            data=[HistoryDataPoint(**d) for d in data],
            count=len(data),
        )
    except HistoryRateLimited as error:
        raise _history_rate_limit_response(error) from error
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取历史数据失败: {str(e)}")


class AiTechnicalRequest(TechnicalFocus):
    """AI 技术分析请求：与图表相同的取数参数，加上当前可见区间"""

    interval: HistoryInterval = HistoryInterval.ONE_DAY
    period: Optional[HistoryPeriod] = None
    start: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    end: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    view_start: Optional[str] = Field(None, max_length=40)
    view_end: Optional[str] = Field(None, max_length=40)
    locale: str = Field("zh", max_length=10)
    operation: Literal["analysis", "drawings"] = "analysis"
    model: Optional[str] = Field(None, min_length=1, max_length=100)


@router.post(
    "/ai-technical/{symbol}",
    summary="AI 技术分析画线",
    description="基于可见K线计算指标与摆动点，由 LLM 选出支撑/阻力位与趋势线，并校验后返回",
)
async def ai_technical_analysis(
    body: AiTechnicalRequest,
    symbol: str = Path(..., min_length=1, max_length=20, pattern=r"^[A-Za-z0-9.\-^=]+$"),
    user_id: str = Depends(get_current_user_id),
    api_keys: UserApiKeysService = Depends(get_user_api_keys_service),
):
    service = get_yfinance_service()
    try:
        history = service.get_history(
            symbol,
            period=(body.period or HistoryPeriod.ONE_YEAR).value,
            interval=body.interval.value,
            start=body.start,
            end=body.end,
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"获取历史数据失败: {str(e)}")
    history = [
        bar for bar in history if None not in (bar["open"], bar["high"], bar["low"], bar["close"])
    ]

    try:
        result = await analyze_chart(
            symbol.upper(),
            body.interval.value,
            history,
            body.view_start,
            body.view_end,
            locale=body.locale,
            categories=body.categories,
            custom_scenarios=body.custom_scenarios,
            operation=body.operation,
            user_api_keys=await api_keys.get_keys_dict(user_id) or None,
            model_id=body.model,
            user_id=user_id,
        )
        saved = StockAnalysisHistory(get_supabase_service()).save(
            user_id,
            symbol.upper(),
            result,
            body.model_dump(mode="json"),
            history,
            kind="drawings" if body.operation == "drawings" else "technical",
        )
        return {**result, "version_id": saved["id"], "saved_at": saved["created_at"]}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except AiNotConfigured:
        raise HTTPException(status_code=503, detail="ai_not_configured")
    except Exception as e:
        logger.exception("AI technical analysis failed for %s", symbol)
        raise HTTPException(status_code=503, detail=f"AI 技术分析暂不可用: {str(e)[:200]}")


class ActivateAnalysisRequest(BaseModel):
    expected_current_id: Optional[str] = Field(
        None,
        pattern=r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
    )


class AiChartJobRequest(AiTechnicalRequest):
    request_id: UUID
    model: str = Field(min_length=1, max_length=100)


@router.post("/chart-jobs/{symbol}", status_code=202)
async def submit_chart_job(
    body: AiChartJobRequest,
    symbol: str = Path(..., min_length=1, max_length=20, pattern=r"^[A-Za-z0-9.\-^=]+$"),
    user_id: str = Depends(get_current_user_id),
    api_keys: UserApiKeysService = Depends(get_user_api_keys_service),
):
    from app.services.technical_analysis import _choose_user_model

    try:
        _choose_user_model(body.model, await api_keys.get_keys_dict(user_id))
        jobs = StockChartJobs(get_supabase_service())
        return await asyncio.to_thread(
            jobs.enqueue, user_id, symbol.upper(), body.model_dump(mode="json")
        )
    except AiNotConfigured:
        raise HTTPException(503, "ai_not_configured")
    except Exception as exc:
        if "ai_job_limit" in str(exc):
            raise HTTPException(429, "ai_job_limit")
        logger.warning("Chart job submission unavailable (%s)", type(exc).__name__)
        raise HTTPException(503, "ai_jobs_unavailable")


@router.get("/chart-jobs/{symbol}")
async def latest_chart_jobs(
    symbol: str = Path(..., min_length=1, max_length=20, pattern=r"^[A-Za-z0-9.\-^=]+$"),
    user_id: str = Depends(get_current_user_id),
):
    try:
        return await asyncio.to_thread(
            StockChartJobs(get_supabase_service()).latest, user_id, symbol.upper()
        )
    except Exception:
        raise HTTPException(503, "ai_jobs_unavailable")


@router.get("/chart-jobs/{symbol}/{job_id}")
async def chart_job_status(
    symbol: str = Path(..., min_length=1, max_length=20, pattern=r"^[A-Za-z0-9.\-^=]+$"),
    job_id: UUID = Path(...),
    user_id: str = Depends(get_current_user_id),
):
    try:
        job = await asyncio.to_thread(
            StockChartJobs(get_supabase_service()).get, user_id, symbol.upper(), str(job_id)
        )
    except Exception:
        raise HTTPException(503, "ai_jobs_unavailable")
    if not job:
        raise HTTPException(404, "ai_job_not_found")
    return job


@router.get("/analysis-history/_index")
async def stock_analysis_index(user_id: str = Depends(get_current_user_id)):
    """Tickers that have AI technical analysis, and those with a conditional trade plan."""

    def load():
        db = get_supabase_service()
        technical: dict[str, dict] = {}
        planned: dict[str, dict] = {}
        offset, size = 0, 500
        while True:
            rows = (
                db.table("stock_analysis_versions")
                .select(
                    "id,ticker,kind,created_at,bias:payload->bias,summary:payload->summary,signals:payload->signals,setup:payload->setup"
                )
                .in_("kind", ["technical", "drawings"])
                .order("created_at", desc=True)
                .order("id", desc=True)
                .range(offset, offset + size - 1)
                .execute()
            ).data or []
            for row in rows:  # newest first: first hit per ticker is the latest
                ticker = str(row["ticker"]).upper()
                item = {
                    "id": row["id"],
                    "ticker": ticker,
                    "created_at": row["created_at"],
                    "bias": row.get("bias"),
                    "summary": row.get("summary"),
                    "signals": row.get("signals") or [],
                    "setup": row.get("setup"),
                }
                if ticker not in technical:
                    technical[ticker] = item
                if row.get("setup") and ticker not in planned:
                    planned[ticker] = item
            if len(rows) < size:
                break
            offset += size
        return {"technical": list(technical.values()), "planned": list(planned.values())}

    try:
        return await asyncio.to_thread(load)
    except Exception:
        logger.exception("Stock analysis index unavailable")
        raise HTTPException(503, "analysis_history_unavailable")


@router.get("/analysis-history/{symbol}")
def stock_analysis_history(
    symbol: str = Path(..., min_length=1, max_length=20, pattern=r"^[A-Za-z0-9.\-^=]+$"),
    kind: str = Query("technical", pattern="^(technical|drawings|research)$"),
    limit: int = Query(10, ge=1, le=50),
    offset: int = Query(0, ge=0),
    scope: Literal["all", "mine"] = Query("all"),
    user_id: str = Depends(get_current_user_id),
):
    try:
        return StockAnalysisHistory(get_supabase_service()).list(
            user_id, symbol.upper(), kind, limit, offset, scope
        )
    except Exception:
        logger.exception("Stock analysis history unavailable")
        raise HTTPException(503, "analysis_history_unavailable")


@router.get("/analysis-history/{symbol}/{version_id}")
def get_stock_analysis_version(
    symbol: str = Path(..., min_length=1, max_length=20, pattern=r"^[A-Za-z0-9.\-^=]+$"),
    version_id: str = Path(..., pattern=r"^[0-9a-fA-F-]{36}$"),
    user_id: str = Depends(get_current_user_id),
):
    try:
        record = StockAnalysisHistory(get_supabase_service()).get(
            user_id, symbol.upper(), version_id
        )
    except Exception:
        raise HTTPException(503, "analysis_history_unavailable")
    if not record:
        raise HTTPException(404, "analysis_not_found")
    return record


@router.patch("/analysis-history/{symbol}/{version_id}/current")
def activate_stock_analysis(
    body: ActivateAnalysisRequest,
    symbol: str = Path(..., min_length=1, max_length=20, pattern=r"^[A-Za-z0-9.\-^=]+$"),
    version_id: str = Path(..., pattern=r"^[0-9a-fA-F-]{36}$"),
    user_id: str = Depends(get_current_user_id),
):
    try:
        return StockAnalysisHistory(get_supabase_service()).activate(
            user_id, symbol.upper(), version_id, body.expected_current_id
        )
    except Exception as exc:
        if "analysis_not_found" in str(exc):
            raise HTTPException(404, "analysis_not_found")
        if "analysis_conflict" in str(exc):
            raise HTTPException(409, "analysis_conflict")
        logger.exception("Stock analysis activation failed")
        raise HTTPException(503, "analysis_history_unavailable")


@router.get(
    "/intraday/{symbol}",
    response_model=HistoryResponse,
    summary="获取日内行情",
    description="获取股票的日内分时数据",
)
def get_intraday(
    symbol: str = Path(..., description="股票代码"),
    interval: str = Query("5m", description="间隔: 1m, 2m, 5m, 15m, 30m, 60m"),
    prepost: bool = Query(True, description="日内 K 线是否包含盘前、盘后和可用的夜盘"),
):
    """获取日内行情数据"""
    try:
        service = get_yfinance_service()
        data = service.get_intraday(symbol, interval=interval, prepost=prepost)
        return HistoryResponse(
            symbol=symbol.upper(),
            period="1d",
            interval=interval,
            data=[HistoryDataPoint(**d) for d in data],
            count=len(data),
        )
    except HistoryRateLimited as error:
        raise _history_rate_limit_response(error) from error
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取日内数据失败: {str(e)}")


@router.get(
    "/sparklines",
    summary="批量获取日内迷你走势",
    description="一次返回多只股票的日内收盘价序列，用于持仓列表迷你走势图；最多 60 个代码，取不到的代码不返回",
)
async def get_market_sparklines(
    symbols: List[str] = Query(..., description="股票代码，支持逗号分隔或重复参数"),
    interval: Literal["1m", "2m", "5m", "15m", "30m", "60m"] = Query("5m"),
):
    service = get_yfinance_service()
    try:
        data = await get_sparklines(
            symbols,
            interval,
            lambda symbol, bar_interval: service.get_intraday(
                symbol, interval=bar_interval, prepost=True
            ),
        )
    except SparklineTooManySymbols as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    return {"interval": interval, "data": data}


# ============================================================
# API 路由 - 基本面数据
# ============================================================


@router.get(
    "/company/{symbol}",
    response_model=CompanyInfoResponse,
    summary="获取公司信息",
    description="获取公司基本信息，包含行业、地址、员工数、业务描述等",
)
def get_company_info(symbol: str = Path(..., description="股票代码")):
    """获取公司基本信息"""
    try:
        service = get_yfinance_service()
        data = service.get_company_info(symbol)
        return CompanyInfoResponse(**data)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取公司信息失败: {str(e)}")


class FundHolding(BaseModel):
    symbol: Optional[str] = None
    name: Optional[str] = None
    weight: float = Field(..., description="Share of fund assets, 0–1")


class FundHoldingsResponse(BaseModel):
    symbol: str
    holdings: List[FundHolding]


@router.get(
    "/fund-holdings/{symbol}",
    response_model=FundHoldingsResponse,
    summary="获取 ETF 前十大持仓",
)
def get_fund_holdings(
    symbol: str = Path(..., pattern=r"^[A-Za-z0-9.\-]{1,12}$", description="ETF 代码"),
):
    try:
        return FundHoldingsResponse(**get_yfinance_service().get_fund_holdings(symbol))
    except Exception:
        logger.exception("Fund holdings unavailable for %s", symbol)
        raise HTTPException(status_code=502, detail="Fund holdings unavailable")


@router.get(
    "/financials/{symbol}",
    response_model=FinancialsResponse,
    summary="获取财务指标",
    description="获取关键财务指标，包含估值、盈利能力、资产负债等",
)
def get_financials(symbol: str = Path(..., description="股票代码")):
    """获取财务指标"""
    try:
        service = get_yfinance_service()
        data = service.get_financials(symbol)
        return FinancialsResponse(**data)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取财务指标失败: {str(e)}")


@router.get("/income-statement/{symbol}", summary="获取利润表", description="获取利润表详细数据")
def get_income_statement(
    symbol: str = Path(..., description="股票代码"),
    quarterly: bool = Query(False, description="是否获取季度数据"),
):
    """获取利润表"""
    try:
        service = get_yfinance_service()
        data = service.get_income_statement(symbol, quarterly=quarterly)
        return {"symbol": symbol.upper(), "quarterly": quarterly, "data": data, "count": len(data)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取利润表失败: {str(e)}")


@router.get(
    "/balance-sheet/{symbol}", summary="获取资产负债表", description="获取资产负债表详细数据"
)
def get_balance_sheet(
    symbol: str = Path(..., description="股票代码"),
    quarterly: bool = Query(False, description="是否获取季度数据"),
):
    """获取资产负债表"""
    try:
        service = get_yfinance_service()
        data = service.get_balance_sheet(symbol, quarterly=quarterly)
        return {"symbol": symbol.upper(), "quarterly": quarterly, "data": data, "count": len(data)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取资产负债表失败: {str(e)}")


@router.get("/cash-flow/{symbol}", summary="获取现金流量表", description="获取现金流量表详细数据")
def get_cash_flow(
    symbol: str = Path(..., description="股票代码"),
    quarterly: bool = Query(False, description="是否获取季度数据"),
):
    """获取现金流量表"""
    try:
        service = get_yfinance_service()
        data = service.get_cash_flow(symbol, quarterly=quarterly)
        return {"symbol": symbol.upper(), "quarterly": quarterly, "data": data, "count": len(data)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取现金流量表失败: {str(e)}")


@router.get(
    "/dividends/{symbol}",
    response_model=DividendsResponse,
    summary="获取股息信息",
    description="获取股息相关信息，包含股息率、派息历史等",
)
def get_dividends(symbol: str = Path(..., description="股票代码")):
    """获取股息信息"""
    try:
        service = get_yfinance_service()
        data = service.get_dividends(symbol)
        return DividendsResponse(
            symbol=data["symbol"],
            dividend_rate=data.get("dividend_rate"),
            dividend_yield=data.get("dividend_yield"),
            trailing_annual_dividend_rate=data.get("trailing_annual_dividend_rate"),
            trailing_annual_dividend_yield=data.get("trailing_annual_dividend_yield"),
            five_year_avg_dividend_yield=data.get("five_year_avg_dividend_yield"),
            payout_ratio=data.get("payout_ratio"),
            ex_dividend_date=data.get("ex_dividend_date"),
            last_dividend_date=data.get("last_dividend_date"),
            last_dividend_value=data.get("last_dividend_value"),
            history=[DividendHistory(**h) for h in data.get("history", [])],
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取股息信息失败: {str(e)}")


# ============================================================
# API 路由 - 交易与持仓
# ============================================================


@router.get(
    "/options/{symbol}",
    response_model=OptionsResponse,
    summary="获取期权数据",
    description="获取期权到期日列表和最近到期日的期权链",
)
def get_options(symbol: str = Path(..., description="股票代码")):
    """获取期权数据"""
    try:
        service = get_yfinance_service()
        data = service.get_options(symbol)
        return OptionsResponse(
            symbol=data["symbol"],
            expirations=data.get("expirations", []),
            options_chain=OptionsChain(**data["options_chain"])
            if data.get("options_chain")
            else None,
            error=data.get("error"),
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取期权数据失败: {str(e)}")


@router.get(
    "/options/{symbol}/{expiration}",
    summary="获取指定到期日期权链",
    description="获取指定到期日的完整期权链数据",
)
def get_options_chain(
    symbol: str = Path(..., description="股票代码"),
    expiration: str = Path(..., description="到期日 (YYYY-MM-DD)"),
):
    """获取指定到期日的期权链"""
    try:
        service = get_yfinance_service()
        data = service.get_options_chain(symbol, expiration)
        return data
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取期权链失败: {str(e)}")


# ============================================================
# API 路由 - 分析师与新闻
# ============================================================


@router.get(
    "/analyst/{symbol}",
    response_model=AnalystResponse,
    summary="获取分析师评级",
    description="获取分析师评级、目标价格和评级历史",
)
def get_analyst_recommendations(symbol: str = Path(..., description="股票代码")):
    """获取分析师评级"""
    try:
        service = get_yfinance_service()
        data = service.get_analyst_recommendations(symbol)
        return AnalystResponse(
            symbol=data["symbol"],
            recommendation_key=data.get("recommendation_key"),
            recommendation_mean=data.get("recommendation_mean"),
            number_of_analyst_opinions=data.get("number_of_analyst_opinions"),
            target_mean_price=data.get("target_mean_price"),
            target_high_price=data.get("target_high_price"),
            target_low_price=data.get("target_low_price"),
            target_median_price=data.get("target_median_price"),
            current_price=data.get("current_price"),
            recommendations=[AnalystRecommendation(**r) for r in data.get("recommendations", [])],
            recommendations_summary=[
                RecommendationSummary(**s) for s in data.get("recommendations_summary", [])
            ],
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取分析师评级失败: {str(e)}")


@router.get(
    "/earnings/{symbol}",
    response_model=EarningsResponse,
    summary="获取盈利数据",
    description="获取盈利历史、盈利预期和盈利日期",
)
def get_earnings(symbol: str = Path(..., description="股票代码")):
    """获取盈利数据"""
    try:
        service = get_yfinance_service()
        data = service.get_earnings(symbol)
        return EarningsResponse(
            symbol=data["symbol"],
            earnings_date=data.get("earnings_date"),
            earnings_quarterly_growth=data.get("earnings_quarterly_growth"),
            revenue_quarterly_growth=data.get("revenue_quarterly_growth"),
            earnings_history=[EarningsHistory(**h) for h in data.get("earnings_history", [])],
            earnings_dates=[EarningsDate(**d) for d in data.get("earnings_dates", [])],
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取盈利数据失败: {str(e)}")


@router.get(
    "/chart-events/{symbol}",
    response_model=ChartEventsResponse,
    summary="获取 K 线图事件",
    description="财报日和分析师评级上调 / 下调，供 K 线图标记",
)
def get_chart_events(symbol: str = Path(..., pattern=r"^[A-Za-z0-9.\-]{1,20}$")):
    """获取财报日和评级变动"""
    service = get_yfinance_service()

    def read(load):
        try:
            return load(symbol.upper())
        except Exception as error:  # noqa: BLE001 — one source must not hide the other
            logger.warning("Chart events unavailable for %s: %s", symbol, error)
            return None

    earnings, ratings = read(service.get_report_dates), read(service.get_rating_changes)
    if earnings is None and ratings is None:
        raise HTTPException(status_code=503, detail="财报日和评级变动暂不可用")
    return ChartEventsResponse(symbol=symbol.upper(), earnings=earnings, ratings=ratings)


# ============================================================
# API 路由 - 综合数据
# ============================================================


@router.get(
    "/overview/{symbol}",
    summary="获取股票综合概览",
    description="一次性获取股票的报价、公司信息和关键财务指标",
)
def get_stock_overview(symbol: str = Path(..., description="股票代码")):
    """获取股票综合概览"""
    try:
        service = get_yfinance_service()

        quote = service.get_quote(symbol)
        company = service.get_company_info(symbol)
        financials = service.get_financials(symbol)

        return {
            "symbol": symbol.upper(),
            "quote": quote,
            "company": company,
            "financials": financials,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"获取综合概览失败: {str(e)}")


@router.get(
    "/valuations",
    summary="批量获取估值指标",
    description="一次返回多只股票的估值倍数、利润率和均线，用于持仓估值表；最多 60 个代码，取不到的列在 unavailable",
)
def get_market_valuations(
    symbols: List[str] = Query(..., description="股票代码，支持逗号分隔或重复参数"),
):
    try:
        data = get_valuations(get_yfinance_service(), symbols)
    except ValuationTooManySymbols as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    if data["unavailable"] and not data["stocks"]:
        raise HTTPException(status_code=503, detail="Valuations unavailable")
    return data


@router.get("/overview-metrics/{symbol}", summary="获取个股概览补充指标")
def get_stock_overview_metrics(
    symbol: str = Path(..., pattern=r"^[A-Za-z0-9.^-]{1,12}$"),
):
    try:
        return get_overview_metrics(get_yfinance_service(), symbol)
    except Exception as error:
        logger.warning("Overview metrics unavailable for %s: %s", symbol, type(error).__name__)
        raise HTTPException(status_code=503, detail="Overview metrics unavailable") from error


class AiFundamentalsRequest(BaseModel):
    model: str = Field(min_length=1, max_length=100)
    locale: Literal["zh", "en"] = "zh"
    regenerate: bool = False


@router.post("/move-reason/{symbol}", summary="AI 说明最近一个交易日为什么涨跌")
async def move_reason(
    body: AiFundamentalsRequest,
    symbol: str = Path(..., pattern=r"^[A-Za-z0-9][A-Za-z0-9.\-]{0,11}$"),
    user_id: str = Depends(get_current_user_id),
    api_keys: UserApiKeysService = Depends(get_user_api_keys_service),
):
    """The user's own model reads dated news and names the reason, or says none was found."""
    from app.services import move_reason as service

    try:
        return await service.explain(
            symbol,
            user_id=user_id,
            model_id=body.model,
            locale=body.locale,
            regenerate=body.regenerate,
            user_api_keys=await api_keys.get_keys_dict(user_id),
        )
    except AiNotConfigured as exc:
        raise HTTPException(503, "ai_not_configured") from exc
    except service.KeyRejected as exc:
        raise HTTPException(400, "ai_key_rejected") from exc
    except service.RateLimited as exc:
        raise HTTPException(429, "ai_rate_limited") from exc
    except service.DataUnavailable as exc:
        raise HTTPException(422, "move_unavailable") from exc
    except service.Invalid as exc:
        raise HTTPException(502, "ai_answer_invalid") from exc
    except TimeoutError as exc:
        raise HTTPException(504, "ai_analysis_timeout") from exc
    except Exception as exc:
        # Provider errors can echo request details; clients get a stable code.
        logger.warning("Move reason unavailable for %s (%s)", symbol.upper(), type(exc).__name__)
        raise HTTPException(503, "ai_unavailable") from exc


@router.post("/ai-fundamentals/{symbol}", summary="AI 个股基本面分析")
async def ai_fundamentals(
    body: AiFundamentalsRequest,
    symbol: str = Path(..., pattern=r"^[A-Za-z0-9][A-Za-z0-9.\-]{0,11}$"),
    user_id: str = Depends(get_current_user_id),
    api_keys: UserApiKeysService = Depends(get_user_api_keys_service),
):
    """The user's own model interprets the overview fundamentals; no buy/sell view."""
    from app.services.fundamental_analysis import (
        FundamentalsDataUnavailable,
        FundamentalsInvalid,
        FundamentalsKeyRejected,
        FundamentalsRateLimited,
        fundamental_analysis_service,
    )

    try:
        return await fundamental_analysis_service.generate(
            symbol,
            user_id=user_id,
            model_id=body.model,
            locale=body.locale,
            regenerate=body.regenerate,
            user_api_keys=await api_keys.get_keys_dict(user_id),
        )
    except AiNotConfigured as exc:
        raise HTTPException(503, "ai_not_configured") from exc
    except FundamentalsKeyRejected as exc:
        raise HTTPException(400, "ai_key_rejected") from exc
    except FundamentalsRateLimited as exc:
        raise HTTPException(429, "ai_rate_limited") from exc
    except FundamentalsDataUnavailable as exc:
        raise HTTPException(422, "fundamentals_unavailable") from exc
    except FundamentalsInvalid as exc:
        raise HTTPException(502, "ai_fundamentals_invalid") from exc
    except TimeoutError as exc:
        raise HTTPException(504, "ai_analysis_timeout") from exc
    except Exception as exc:
        # Provider errors can echo request details; clients get a stable code.
        logger.warning(
            "AI fundamentals unavailable for %s (%s)", symbol.upper(), type(exc).__name__
        )
        raise HTTPException(503, "ai_unavailable") from exc
