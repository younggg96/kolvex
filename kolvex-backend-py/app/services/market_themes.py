"""Stocks in each heatmap theme: a hand-kept list, because no quote source carries themes.

A stock belongs here when the theme is a main part of its business, it is listed on a US exchange
and was worth at least $300 million when added. It may be in more than one theme. Renamed and
delisted tickers stop returning quotes; the heatmap logs them so the list can be corrected.
"""

from typing import NamedTuple


class Theme(NamedTuple):
    key: str
    group: str
    group_zh: str
    name: str
    name_zh: str
    symbols: tuple[str, ...]


_TECH = ("Technology & AI", "科技与 AI")
_ENERGY = ("Energy & resources", "能源与资源")
_MOBILITY = ("Mobility, space & defense", "出行、太空与国防")
_FINANCE = ("Finance, consumer & health", "金融、消费与医药")

THEMES: tuple[Theme, ...] = tuple(
    Theme(key, *group, name, name_zh, tuple(symbols.split()))
    for key, group, name, name_zh, symbols in (
        (
            "mega-cap-tech",
            _TECH,
            "Big Tech",
            "科技巨头",
            "AAPL GOOGL MSFT NVDA AMZN AVGO META TSLA",
        ),
        (
            "ai-chips",
            _TECH,
            "AI chips",
            "AI 芯片",
            "NVDA AVGO TSM AMD INTC ARM QCOM MRVL ALAB CBRS LSCC AMBA",
        ),
        (
            "analog-power-chips",
            _TECH,
            "Analog & power chips",
            "模拟与功率芯片",
            "TXN ADI MPWR NXPI MCHP ON SITM NVTS WOLF",
        ),
        (
            "memory",
            _TECH,
            "Memory & storage",
            "存储",
            "SKHY MU STX WDC SNDK P NTAP RMBS SIMO PENG",
        ),
        (
            "optical",
            _TECH,
            "Optical networking",
            "光模块与光通信",
            "GLW LITE COHR NOK CIEN MTSI CRDO FN SMTC VIAV AAOI AXTI POET ADTN LWLG",
        ),
        (
            "chip-equipment",
            _TECH,
            "Chip equipment & materials",
            "半导体设备与材料",
            "ASML AMAT LRCX KLAC TER Q ENTG MKSI NVMI ONTO FORM CAMT ACLS KLIC ACMR VECO COHU "
            "UCTT AEHR PLAB ICHR",
        ),
        (
            "ai-servers",
            _TECH,
            "AI servers & networking",
            "AI 服务器与网络",
            "CSCO ANET DELL APH HPE TEL FLEX JBL CLS SMCI SANM TTMI",
        ),
        (
            "ai-cloud",
            _TECH,
            "AI cloud & data centers",
            "AI 云与数据中心",
            "ORCL EQIX DLR CRWV NBIS DOCN HUT IREN WULF GLXY CORZ APLD CIFR CSQR IOND SHAZ KEEL",
        ),
        (
            "ai-software",
            _TECH,
            "AI software & models",
            "AI 软件与模型",
            "ANT PLTR APP CRM SNOW NOW DDOG MDB TEM PATH SOUN AI BBAI",
        ),
        (
            "enterprise-software",
            _TECH,
            "Enterprise software",
            "企业软件",
            "CRM NOW ADBE INTU WDAY TEAM DT GTLB ESTC HUBS FIG MNDY",
        ),
        (
            "cybersecurity",
            _TECH,
            "Cybersecurity",
            "网络安全",
            "PANW CRWD FTNT NET ZS OKTA RBRK CHKP FFIV GEN NTSK SAIL S QLYS BB CVLT TENB RPD",
        ),
        (
            "quantum",
            _TECH,
            "Quantum computing",
            "量子计算",
            "QNT IONQ RGTI QBTS IQMX INFQ QUBT PSQL XNDU ARQQ LAES HQ",
        ),
        (
            "data-center-power",
            _ENERGY,
            "Data center power & cooling",
            "数据中心电力与散热",
            "GEV ETN PWR TT JCI VRT BE FIX EME HUBB NVT GNRC MOD INIO STRL AAON IESC FPS VICR "
            "POWL ACCV",
        ),
        (
            "nuclear",
            _ENERGY,
            "Nuclear & uranium",
            "核电与铀",
            "CEG VST CCJ TLN BWXT NXE XE OKLO UEC UUUU DNN LEU SMR STDN UROY ASPI NNE",
        ),
        (
            "natural-gas",
            _ENERGY,
            "Natural gas & LNG",
            "天然气与 LNG",
            "WMB KMI LNG EQT VG EXE RRC AR",
        ),
        (
            "solar-storage",
            _ENERGY,
            "Solar & storage",
            "太阳能与储能",
            "FSLR NXT MWH ENPH RUN QS FLNC SEDG AMPX SHLS EOSE ARRY",
        ),
        (
            "gold-silver",
            _ENERGY,
            "Gold & silver",
            "黄金与白银",
            "NEM AEM WPM B FNV AU GFI RGLD KGC PAAS CDE AGI HMY HL AG SSRM EXK SSMR SVM",
        ),
        (
            "copper",
            _ENERGY,
            "Copper",
            "铜",
            "SCCO FCX TECK HBM ERO",
        ),
        (
            "critical-minerals",
            _ENERGY,
            "Rare earths, lithium & critical minerals",
            "稀土、锂与关键矿产",
            "SQM ALB MP USAR PPTA UUUU TMC IMC CRML LAC UAMY NB",
        ),
        (
            "space",
            _MOBILITY,
            "Space",
            "太空",
            "SPCX RKLB GSAT ASTS VSAT MDA KRMN PL FLY HAWK LUNR RDW AADX VOYG BKSY YSS SATL SPIR",
        ),
        (
            "defense-drones",
            _MOBILITY,
            "Defense, drones & eVTOL",
            "国防、无人机与 eVTOL",
            "RTX LMT GD NOC LHX DRS AVAV KTOS MRCY BETA JOBY ONDS ACHR LYNX AVEX UMAC RCAT",
        ),
        (
            "robotics",
            _MOBILITY,
            "Robotics & automation",
            "机器人与自动化",
            "TSLA ISRG ROK TER SYM ZBRA CGNX AGLT",
        ),
        (
            "autonomous-driving",
            _MOBILITY,
            "Autonomous driving",
            "自动驾驶",
            "TSLA UBER AUR LYFT MBLY HSAI OUST PONY WRD",
        ),
        (
            "electric-vehicles",
            _MOBILITY,
            "EVs & automakers",
            "电动车与整车",
            "TSLA GM F RIVN LI XPEV NIO LCID",
        ),
        (
            "crypto",
            _FINANCE,
            "Crypto-related",
            "加密货币相关",
            "HOOD MSTR COIN CRCL BMNR RIOT FIGR GLXY BLSH XXI PURR MARA ETOR CLSK SBET BTDR",
        ),
        (
            "fintech",
            _FINANCE,
            "Fintech",
            "金融科技",
            "HOOD NU PYPL XYZ FISV AFRM TOST SOFI CHYM WSE PAYP KLAR BILL DAVE UPST",
        ),
        (
            "china",
            _FINANCE,
            "China ADRs",
            "中概股",
            "BABA PDD NTES JD TCOM BEKE BIDU TME FUTU LI YMM XPEV EDU NIO VIPS TAL BILI KC",
        ),
        (
            "digital-ads",
            _FINANCE,
            "Digital ads & social media",
            "数字广告与社交",
            "GOOGL META APP RDDT PINS SNAP TTD LFTO MGNI",
        ),
        (
            "streaming-gaming",
            _FINANCE,
            "Streaming & gaming",
            "流媒体与游戏",
            "NFLX DIS SPOT RBLX SE TTWO U",
        ),
        (
            "weight-loss-drugs",
            _FINANCE,
            "Weight-loss drugs",
            "减肥药",
            "LLY AMGN NVO PFE VKTX HIMS KLRA GPCR",
        ),
        (
            "gene-ai-drugs",
            _FINANCE,
            "Gene editing & AI drug discovery",
            "基因与 AI 制药",
            "ILMN TXG TWST CRSP BEAM RXRX SDGR GENB NTLA ABSI PRME",
        ),
    )
)
