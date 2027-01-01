import type { Filing } from "./freeResearch";

type Label = readonly [en: string, zh: string];

/** What each item of an 8-K reports. 9.01 only says that exhibits are attached. */
const ITEMS: Record<string, Label> = {
  "1.01": ["Signed a material agreement", "签订重大协议"],
  "1.02": ["Ended a material agreement", "终止重大协议"],
  "1.03": ["Bankruptcy or receivership", "破产或接管"],
  "1.05": ["Cybersecurity incident", "重大网络安全事件"],
  "2.01": ["Completed an acquisition or sale", "完成收购或出售资产"],
  "2.02": ["Operating results", "公布经营业绩"],
  "2.03": ["Took on new debt or a similar obligation", "新增债务或类似义务"],
  "2.04": ["Debt obligation triggered early", "债务被触发提前偿还"],
  "2.05": ["Restructuring or layoff costs", "重组或裁员费用"],
  "2.06": ["Material impairment", "重大资产减值"],
  "3.01": ["Delisting notice or listing transfer", "退市通知或转板"],
  "3.02": ["Unregistered share sale", "非公开发行股票"],
  "3.03": ["Changed shareholder rights", "股东权利变更"],
  "4.01": ["Changed auditor", "更换审计师"],
  "4.02": ["Past financials no longer reliable", "过往财报不再可靠"],
  "5.01": ["Change of control", "控制权变更"],
  "5.02": ["Executive or director change, or their pay", "高管或董事变动、薪酬安排"],
  "5.03": ["Changed bylaws or fiscal year", "修改公司章程或财年"],
  "5.07": ["Shareholder vote results", "股东大会投票结果"],
  "5.08": ["Director nomination deadline", "董事提名期限"],
  "7.01": ["Information shared with investors", "向投资者公开披露信息"],
  "8.01": ["Other event", "其他事项"],
};

const FORMS: Record<string, Label> = {
  "6-K": ["Foreign company report", "境外公司临时公告"],
  "S-1": ["Registered to sell shares", "申请发行证券"],
  "S-3": ["Registered to sell securities", "登记发行证券"],
  "S-3ASR": ["Registered to sell securities", "登记发行证券"],
  "424B4": ["Securities offering prospectus", "证券发行说明书"],
  "424B5": ["Securities offering prospectus", "证券发行说明书"],
  "DEF 14A": ["Shareholder meeting proxy statement", "股东大会委托书"],
};

/** What a filing announces, in its own order; never empty. */
export function announcementLabels(filing: Pick<Filing, "form" | "items">): Label[] {
  const named = (filing.items ?? []).map((item) => ITEMS[item]).filter(Boolean);
  if (named.length) return named;
  return [FORMS[filing.form] ?? ["Current report", "临时报告"]];
}
