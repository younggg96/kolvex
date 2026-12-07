import assert from "node:assert/strict";
import test from "node:test";
import type { TradingAnalysis } from "../src/lib/contentTypes";
import {
  applyResearchTranslation,
  researchLanguage,
  storedTranslation,
} from "../src/lib/researchTranslation";

const report = {
  id: "r1",
  ticker: "MSFT",
  status: "completed",
  market_report: "Market",
  news_report: "News",
  investment_debate: {
    bull_history: "Bull",
    bear_history: "Bear",
    history: "",
    current_response: "",
    judge_decision: "Judge",
  },
  translations: { zh: { market_report: "市场", news_report: "  " } },
} as unknown as TradingAnalysis;

test("a stored translation overlays filled fields and keeps the rest original", () => {
  const out = applyResearchTranslation(report, {
    market_report: "市场",
    news_report: "  ",
    investment_debate: { judge_decision: "评审", bull_history: "" },
  });
  assert.equal(out.market_report, "市场");
  assert.equal(out.news_report, "News");
  assert.equal(out.investment_debate?.judge_decision, "评审");
  assert.equal(out.investment_debate?.bull_history, "Bull");
  assert.equal(
    report.market_report,
    "Market",
    "the source record is not changed",
  );
  assert.equal(applyResearchTranslation(report, null), report);
});

test("the reader's language picks the stored translation", () => {
  assert.equal(researchLanguage("zh"), "zh");
  assert.equal(researchLanguage("zh-CN"), "zh");
  assert.equal(researchLanguage("en"), "en");
  assert.equal(storedTranslation(report, "zh")?.market_report, "市场");
  assert.equal(storedTranslation(report, "ja"), null);
});
