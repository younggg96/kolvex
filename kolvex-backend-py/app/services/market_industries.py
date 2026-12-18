"""Yahoo Finance industry taxonomy with the Chinese names shown in the product."""

import re
from typing import NamedTuple


class Industry(NamedTuple):
    key: str
    sector: str
    sector_zh: str
    # Exact Yahoo name, used as the screener operand.
    yahoo: str
    name: str
    name_zh: str


_SECTORS_ZH = {
    "Basic Materials": "原材料",
    "Communication Services": "通信服务",
    "Consumer Cyclical": "可选消费",
    "Consumer Defensive": "必需消费",
    "Energy": "能源",
    "Financial Services": "金融",
    "Healthcare": "医疗健康",
    "Industrials": "工业",
    "Real Estate": "房地产",
    "Technology": "科技",
    "Utilities": "公用事业",
}

_NAMES: dict[str, dict[str, str]] = {
    "Basic Materials": {
        "Agricultural Inputs": "农业投入品",
        "Aluminum": "铝",
        "Building Materials": "建筑材料",
        "Chemicals": "化工",
        "Coking Coal": "焦煤",
        "Copper": "铜",
        "Gold": "黄金",
        "Lumber & Wood Production": "木材生产",
        "Other Industrial Metals & Mining": "其他工业金属与采矿",
        "Other Precious Metals & Mining": "其他贵金属与采矿",
        "Paper & Paper Products": "纸业",
        "Silver": "白银",
        "Specialty Chemicals": "特种化工",
        "Steel": "钢铁",
    },
    "Communication Services": {
        "Advertising Agencies": "广告代理",
        "Broadcasting": "广播",
        "Electronic Gaming & Multimedia": "电子游戏与多媒体",
        "Entertainment": "娱乐",
        "Internet Content & Information": "互联网内容与信息",
        "Publishing": "出版",
        "Telecom Services": "电信服务",
    },
    "Consumer Cyclical": {
        "Apparel Manufacturing": "服装制造",
        "Apparel Retail": "服装零售",
        "Auto & Truck Dealerships": "汽车经销",
        "Auto Manufacturers": "汽车制造",
        "Auto Parts": "汽车零部件",
        "Department Stores": "百货商店",
        "Footwear & Accessories": "鞋类与配饰",
        "Furnishings, Fixtures & Appliances": "家具与家电",
        "Gambling": "博彩",
        "Home Improvement Retail": "家居装修零售",
        "Internet Retail": "互联网零售",
        "Leisure": "休闲用品",
        "Lodging": "酒店住宿",
        "Luxury Goods": "奢侈品",
        "Packaging & Containers": "包装与容器",
        "Personal Services": "个人服务",
        "Recreational Vehicles": "休闲车",
        "Residential Construction": "住宅建筑",
        "Resorts & Casinos": "度假村与赌场",
        "Restaurants": "餐厅",
        "Specialty Retail": "专业零售",
        "Textile Manufacturing": "纺织制造",
        "Travel Services": "旅游服务",
    },
    "Consumer Defensive": {
        "Beverages—Brewers": "啤酒",
        "Beverages—Non-Alcoholic": "非酒精饮料",
        "Beverages—Wineries & Distilleries": "葡萄酒与烈酒",
        "Confectioners": "糖果",
        "Discount Stores": "折扣店",
        "Education & Training Services": "教育与培训",
        "Farm Products": "农产品",
        "Food Distribution": "食品分销",
        "Grocery Stores": "食品杂货店",
        "Household & Personal Products": "家庭与个人用品",
        "Packaged Foods": "包装食品",
        "Tobacco": "烟草",
    },
    "Energy": {
        "Oil & Gas Drilling": "油气钻探",
        "Oil & Gas E&P": "油气勘探与生产",
        "Oil & Gas Equipment & Services": "油气设备与服务",
        "Oil & Gas Integrated": "综合油气",
        "Oil & Gas Midstream": "油气中游",
        "Oil & Gas Refining & Marketing": "油气炼化与销售",
        "Thermal Coal": "动力煤",
        "Uranium": "铀",
    },
    "Financial Services": {
        "Asset Management": "资产管理",
        "Banks—Diversified": "多元化银行",
        "Banks—Regional": "地区银行",
        "Capital Markets": "资本市场",
        "Credit Services": "信贷服务",
        "Financial Conglomerates": "金融集团",
        "Financial Data & Stock Exchanges": "金融数据与交易所",
        "Insurance Brokers": "保险经纪",
        "Insurance—Diversified": "多元化保险",
        "Insurance—Life": "人寿保险",
        "Insurance—Property & Casualty": "财产与意外保险",
        "Insurance—Reinsurance": "再保险",
        "Insurance—Specialty": "专业保险",
        "Mortgage Finance": "抵押贷款",
        "Shell Companies": "空壳公司",
    },
    "Healthcare": {
        "Biotechnology": "生物技术",
        "Diagnostics & Research": "诊断与研究",
        "Drug Manufacturers—General": "大型制药",
        "Drug Manufacturers—Specialty & Generic": "专科与仿制药",
        "Health Information Services": "医疗信息服务",
        "Healthcare Plans": "医疗保险计划",
        "Medical Care Facilities": "医疗机构",
        "Medical Devices": "医疗设备",
        "Medical Distribution": "医药分销",
        "Medical Instruments & Supplies": "医疗器械与用品",
        "Pharmaceutical Retailers": "药品零售",
    },
    "Industrials": {
        "Aerospace & Defense": "航空航天与国防",
        "Airlines": "航空公司",
        "Airports & Air Services": "机场与航空服务",
        "Building Products & Equipment": "建筑产品与设备",
        "Business Equipment & Supplies": "办公设备与用品",
        "Conglomerates": "综合企业",
        "Consulting Services": "咨询服务",
        "Electrical Equipment & Parts": "电气设备与零件",
        "Engineering & Construction": "工程与建筑",
        "Farm & Heavy Construction Machinery": "农业与重型机械",
        "Industrial Distribution": "工业分销",
        "Infrastructure Operations": "基础设施运营",
        "Integrated Freight & Logistics": "综合货运与物流",
        "Marine Shipping": "海运",
        "Metal Fabrication": "金属加工",
        "Pollution & Treatment Controls": "污染治理",
        "Railroads": "铁路运输",
        "Rental & Leasing Services": "租赁服务",
        "Security & Protection Services": "安防服务",
        "Specialty Business Services": "专业商业服务",
        "Specialty Industrial Machinery": "专用工业机械",
        "Staffing & Employment Services": "人力资源服务",
        "Tools & Accessories": "工具与配件",
        "Trucking": "卡车运输",
        "Waste Management": "废物管理",
    },
    "Real Estate": {
        "REIT—Diversified": "多元化 REIT",
        "REIT—Healthcare Facilities": "医疗 REIT",
        "REIT—Hotel & Motel": "酒店 REIT",
        "REIT—Industrial": "工业 REIT",
        "REIT—Mortgage": "抵押 REIT",
        "REIT—Office": "办公 REIT",
        "REIT—Residential": "住宅 REIT",
        "REIT—Retail": "零售 REIT",
        "REIT—Specialty": "专业 REIT",
        "Real Estate Services": "房地产服务",
        "Real Estate—Development": "房地产开发",
        "Real Estate—Diversified": "多元化房地产",
    },
    "Technology": {
        "Communication Equipment": "通信设备",
        "Computer Hardware": "计算机硬件",
        "Consumer Electronics": "消费电子",
        "Electronic Components": "电子元件",
        "Electronics & Computer Distribution": "电子与计算机分销",
        "Information Technology Services": "信息技术服务",
        "Scientific & Technical Instruments": "科学与技术仪器",
        "Semiconductor Equipment & Materials": "半导体设备与材料",
        "Semiconductors": "半导体",
        "Software—Application": "应用软件",
        "Software—Infrastructure": "基础设施软件",
        "Solar": "太阳能",
    },
    "Utilities": {
        "Utilities—Diversified": "多元化公用事业",
        "Utilities—Independent Power Producers": "独立发电商",
        "Utilities—Regulated Electric": "受监管电力",
        "Utilities—Regulated Gas": "受监管燃气",
        "Utilities—Regulated Water": "受监管水务",
        "Utilities—Renewable": "可再生能源公用事业",
    },
}


def _key(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


INDUSTRIES: tuple[Industry, ...] = tuple(
    Industry(_key(yahoo), sector, _SECTORS_ZH[sector], yahoo, yahoo.replace("—", " – "), zh)
    for sector, names in _NAMES.items()
    for yahoo, zh in names.items()
)
