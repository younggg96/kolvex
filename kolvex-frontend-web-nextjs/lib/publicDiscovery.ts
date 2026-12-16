import type { YouTubeDailySummary } from "./youtubeOpinionsApi";

// Display aliases only. Never replace source text or use a company name to infer a ticker.
const aliases: Record<string, string> = {
  NVDA: "英伟达",
  AAPL: "苹果",
  MSFT: "微软",
  TSLA: "特斯拉",
  AMZN: "亚马逊",
  GOOG: "谷歌",
  GOOGL: "谷歌",
  META: "Meta 平台",
  AMD: "超威半导体",
  AVGO: "博通",
  ORCL: "甲骨文",
  MU: "美光科技",
  INTC: "英特尔",
  QCOM: "高通",
  TSM: "台积电",
  ASML: "阿斯麦",
  ARM: "安谋",
  NFLX: "奈飞",
  ADBE: "奥多比",
  CRM: "赛富时",
  IBM: "国际商业机器",
  DELL: "戴尔科技",
  HPQ: "惠普",
  PLTR: "帕兰提尔",
  MSTR: "微策略",
  UBER: "优步",
  DIS: "迪士尼",
  BABA: "阿里巴巴",
  JD: "京东",
  PDD: "拼多多",
  BIDU: "百度",
  NIO: "蔚来",
  LI: "理想汽车",
  XPEV: "小鹏汽车",
  NTES: "网易",
  BILI: "哔哩哔哩",
  TME: "腾讯音乐",
  JPM: "摩根大通",
  BAC: "美国银行",
  GS: "高盛",
  MS: "摩根士丹利",
  C: "花旗集团",
  WFC: "富国银行",
  V: "维萨",
  MA: "万事达卡",
  "BRK.B": "伯克希尔·哈撒韦",
  "BRK.A": "伯克希尔·哈撒韦",
  WMT: "沃尔玛",
  COST: "好市多",
  KO: "可口可乐",
  PEP: "百事公司",
  MCD: "麦当劳",
  SBUX: "星巴克",
  NKE: "耐克",
  PG: "宝洁",
  HD: "家得宝",
  LLY: "礼来",
  JNJ: "强生",
  PFE: "辉瑞",
  UNH: "联合健康",
  MRK: "默沙东",
  MRNA: "莫德纳",
  XOM: "埃克森美孚",
  CVX: "雪佛龙",
  BA: "波音",
  CAT: "卡特彼勒",
  GE: "通用电气航空",
  F: "福特汽车",
  GM: "通用汽车",
  UPS: "联合包裹",
  FDX: "联邦快递",
  T: "美国电话电报",
  VZ: "威瑞森",
  CSCO: "思科",
  TXN: "德州仪器",
  AMAT: "应用材料",
  LRCX: "泛林集团",
  KLAC: "科磊",
  PANW: "帕洛阿尔托网络",
  SMCI: "超微电脑",
  WDC: "西部数据",
  STX: "希捷科技",
  SNDK: "闪迪",
};
export function chineseName(ticker: string, fallback?: string | null) {
  return Object.prototype.hasOwnProperty.call(aliases, ticker) ? aliases[ticker] : fallback;
}
export function validDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day);
}
export function archiveDays(days: YouTubeDailySummary[] = []) {
  return days
    .filter((d) => validDay(d.date) && d.total > 0)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function perShare(eps: string, multiple: string, growth?: string) {
  const values = (growth === undefined ? [eps, multiple] : [eps, multiple, growth]).map(Number);
  if (!values.every((n) => Number.isFinite(n) && n > 0)) return null;
  const pe = values[1] * (values[2] ?? 1);
  const value = values[0] * pe;
  return Number.isFinite(value) && value > 0 ? { pe, value } : null;
}
