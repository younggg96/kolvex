import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { MODEL_CONFIGS } from "../src/lib/aiModels";
const web = new URL("../../kolvex-frontend-web-nextjs/", import.meta.url);
const native = new URL("../src/lib/", import.meta.url);
function ast(url: URL) {
  return ts.createSourceFile(
    url.pathname,
    readFileSync(url, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
}
function canonical(node: ts.Node): unknown {
  if (ts.isParenthesizedExpression(node)) return canonical(node.expression);
  if (ts.isParenthesizedTypeNode(node)) return canonical(node.type);
  const children: unknown[] = [];
  ts.forEachChild(node, (child) => {
    children.push(canonical(child));
  });
  return {
    kind: node.kind,
    text:
      ts.isStringLiteral(node) && ts.isImportDeclaration(node.parent)
        ? // The Web imports "@/lib/x"; the App has no path alias and imports "./x".
          node.text.replace(/^@\/lib\//, "./")
        : ts.isIdentifier(node) ||
            ts.isStringLiteral(node) ||
            ts.isNumericLiteral(node)
          ? node.text
          : undefined,
    children,
  };
}
test("native model choices track the current Web model catalogue", () => {
  const source = ast(new URL("lib/aiModels.ts", web));
  let list: ts.ArrayLiteralExpression | undefined;
  function visit(node: ts.Node) {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(source) === "MODEL_CONFIGS" &&
      node.initializer &&
      ts.isArrayLiteralExpression(node.initializer)
    )
      list = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(list);
  const models = list.elements.map((element) => {
    assert.ok(ts.isObjectLiteralExpression(element));
    return Object.fromEntries(
      element.properties.map((prop) => {
        assert.ok(ts.isPropertyAssignment(prop));
        const key = ts.isStringLiteral(prop.name)
          ? prop.name.text
          : prop.name.getText(source);
        const value = prop.initializer;
        assert.ok(
          ts.isStringLiteral(value) ||
            value.kind === ts.SyntaxKind.TrueKeyword ||
            value.kind === ts.SyntaxKind.FalseKeyword,
        );
        return [
          key,
          ts.isStringLiteral(value)
            ? value.text
            : value.kind === ts.SyntaxKind.TrueKeyword,
        ];
      }),
    );
  });
  assert.deepEqual(MODEL_CONFIGS, models);
});
for (const file of [
  "format.ts",
  "marketBenchmarks.ts",
  "marketObservations.ts",
  "marketComparison.ts",
  "freeResearch.ts",
  "creatorDistillation.ts",
  "opinionDates.ts",
  "opinionOutcome.ts",
  "optionsActivity.ts",
  "paperTradingReviews.ts",
  "stockPaperTrading.ts",
  "topicTrending.ts",
]) {
  test(`native ${file} retains Web catalogue/range semantics`, () => {
    assert.deepEqual(
      canonical(ast(new URL(file, native))),
      canonical(ast(new URL(`lib/${file}`, web))),
    );
  });
}
test("native indicator formulas retain the Web financial calculations", () => {
  const source = ast(new URL("components/youtube/chart/indicators.ts", web));
  const client = ast(new URL("technicalIndicators.ts", native));
  const functions = (file: ts.SourceFile) =>
    new Map(
      file.statements
        .filter(ts.isFunctionDeclaration)
        .map((fn) => [fn.name?.text, canonical(fn)]),
    );
  const expected = functions(source),
    actual = functions(client);
  for (const key of [
    "sma",
    "ema",
    "vwap",
    "bollinger",
    "computeIndicators",
    "rsi",
    "macd",
    "kdj",
  ])
    assert.deepEqual(actual.get(key), expected.get(key), key);
});
test("native chat questions drop old page context as the Web does", () => {
  const declarations = (file: ts.SourceFile) => {
    const found = new Map<string, unknown>();
    ts.forEachChild(file, (node) => {
      if (ts.isFunctionDeclaration(node) && node.name)
        found.set(node.name.text, canonical(node));
      if (ts.isVariableStatement(node))
        for (const item of node.declarationList.declarations)
          found.set(item.name.getText(), canonical(item));
    });
    return found;
  };
  const expected = declarations(
    ast(new URL("components/chat/pageEvidence.ts", web)),
  );
  const actual = declarations(ast(new URL("pageEvidence.ts", native)));
  for (const name of ["LEGACY_CONTEXT", "visibleQuestion"]) {
    assert.ok(expected.has(name), name);
    assert.deepEqual(actual.get(name), expected.get(name), name);
  }
});
test("native X media assets keep the Web's shape", () => {
  const find = (file: ts.SourceFile) => {
    let found: unknown;
    ts.forEachChild(file, (node) => {
      if (ts.isInterfaceDeclaration(node) && node.name.text === "XMediaAsset")
        found = canonical(node);
    });
    return found;
  };
  const expected = find(ast(new URL("lib/xContentApi.ts", web)));
  assert.ok(expected);
  assert.deepEqual(find(ast(new URL("contentTypes.ts", native))), expected);
});
for (const [file, names] of [
  [
    "economicIndicators.ts",
    ["indicatorPeriod", "indicatorValue", "MACRO_RANGES", "macroHistory"],
  ],
  ["marketEvents.ts", ["eventTime", "EVENT_CATEGORIES"]],
  ["fedwatch.ts", ["mostLikely", "meetingGrid"]],
  [
    "fearGreed.ts",
    [
      "FEAR_GREED_RATINGS",
      "FEAR_GREED_BANDS",
      "bandFor",
      "toDate",
      "isoDate",
      "monthBefore",
      "lastMonth",
    ],
  ],
  [
    "researchRunComparison.ts",
    ["sourceLinks", "checkedFigures", "compareResearchRuns"],
  ],
  [
    "aiAssistantSettings.ts",
    [
      "MAX_AGENT_OPTIONS",
      "AGENT_REQUIRED_SKILL",
      "parse",
      "allowedAgents",
      "panelSkills",
    ],
  ],
  [
    "researchWorkspaceApi.ts",
    [
      "CHAT_AGENTS",
      "SPECIALIST_RESEARCH_AGENTS",
      "MAX_RESEARCH_AGENTS",
      "isChatAgent",
    ],
  ],
  [
    "positionManagement.ts",
    [
      "PLAN_PRESETS",
      "parsePlan",
      "parsePctInput",
      "groupSymbol",
      "summarizeExposure",
      "buildPositionRows",
      "exposureAdjustment",
      "targetsTotal",
      "applyPreset",
      "matchingPreset",
      "proportionalTargets",
      "checkPlan",
    ],
  ],
  [
    "portfolioManualImport.ts",
    [
      "extractJsonText",
      "optionContractSymbol",
      "parseManualImport",
      "summarizeManualImport",
    ],
  ],
  ["tokenUsage.ts", ["formatTokens"]],
  ["stockDiscovery.ts", ["sameOrder", "reconcileStockObservationRanking"]],
  [
    "topicMarketData.ts",
    ["TOPIC_MARKET_DATA", "indicatorFacts", "fedWatchFact"],
  ],
  [
    "briefCreatorViews.ts",
    [
      "EDITION_TIME_ET",
      "NEW_YORK",
      "newYorkOffset",
      "newYorkTimeToUtc",
      "briefDigestUntil",
      "topicsNotCollectedYet",
    ],
  ],
  [
    "contentShare.ts",
    [
      "SHARE_ORIGIN",
      "MAX_SELECTION_CHARS",
      "isSavedMessageId",
      "isShareId",
      "sharePath",
      "shareUrl",
      "SHARE_KIND_LABELS",
      "chartText",
      "markdownToText",
      "shareHeadline",
      "shareBody",
      "shareSummary",
      "sharePosterContent",
      "shareSourceUrl",
      "shareText",
      "shareComposerText",
      "shareSocialLinks",
      "shareEmailLink",
    ],
  ],
  ["shareTheme.ts", ["themedShareId"]],
  [
    "marketRisk.ts",
    [
      "HISTORY_RANGES",
      "RISK_LEVEL_LABELS",
      "RISK_STAGE_LABELS",
      "STAGE_ORDER",
      "formatMetric",
      "levelTone",
      "metricChange",
      "stageSpans",
      "stageTone",
      "statusTone",
      "termStructureShape",
    ],
  ],
  [
    "themePalettes.ts",
    [
      "THEME_PALETTES",
      "DEFAULT_PALETTE",
      "MARKET_PALETTE_INDEX",
      "marketPalette",
      "isThemePalette",
    ],
  ],
  [
    "xhsSentiment.ts",
    [
      "XHS_STANCES",
      "stanceLabel",
      "countsTotal",
      "stanceShares",
      "dominantStance",
      "negativeCount",
      "neighbours",
      "isIsoDate",
      "canOpenXhsSource",
      "marketWindow",
      "dailyChanges",
    ],
  ],
  ["xSentiment.ts", ["toSource", "toDayView"]],
  [
    "personUpdates.ts",
    [
      "PERSON_UPDATE_ZONES",
      "personUpdateTime",
      "FED_OFFICIALS",
      "personKey",
      "PERSON_AVATARS",
      "FED_SEAL_AVATAR",
      "personAvatar",
      "isFedOfficial",
      "startOfYesterday",
      "personUpdatePeople",
      "FED_GROUP",
      "personUpdateRail",
      "matchesPersonFilter",
    ],
  ],
  ["searchStocks.ts", ["rankStockResults", "stockMatchScore"]],
  [
    "chart/settings.ts",
    [
      "CHART_COLOR_TOKENS",
      "CANDLE_PARTS",
      "DEFAULT_CHART_SETTINGS",
      "parseChartSettings",
      "tokenColor",
      "candlePaint",
      "intervalMinutes",
      "barSession",
      "extendedRuns",
      "snapCrosshair",
    ],
  ],
  [
    "chart/graph.ts",
    [
      "dateTickIndices",
      "priceTickValues",
      "advancedPriceTickValues",
      "zoomPriceDomain",
    ],
  ],
  [
    "chart/replay.ts",
    ["REPLAY_SPEEDS", "defaultReplayStart", "replayPosition", "replayWindow"],
  ],
  ["creatorSharing.ts", ["creatorVideoSummary", "creatorShareContent"]],
  [
    "earningsReview.ts",
    ["datedEarnings", "earningsOpinionPairs", "earningsCloseReaction"],
  ],
  ["opinionActivity.ts", ["recentOpinionUpdates", "opinionVideoUrl"]],
  [
    "opinionReview.ts",
    [
      "reviewFigure",
      "edge",
      "binLabel",
      "callDirection",
      "rankingDirection",
      "horizonLabel",
      "relativeDirection",
      "magnitude",
      "beatCount",
      "zeroPosition",
      "segmentLabel",
      "histogramHeights",
      "benchmarkPath",
      "benchmarkChange",
      "binQuery",
      "rankedCreators",
      "readReviewRoute",
      "reviewRouteSearch",
      "readRankingHorizon",
      "publishedKey",
      "creatorStocks",
      "matchCreators",
    ],
  ],
  [
    "portfolioCommunity.ts",
    [
      "COMMUNITY_SETTING_KEYS",
      "COMMUNITY_AMOUNT_KEYS",
      "communitySettingsFrom",
      "sharesAmounts",
      "holdingTicker",
      "memberName",
      "memberSyncLabel",
      "communityColumns",
      "COMMENT_MAX_LENGTH",
      "mergeCommentPages",
      "removeComment",
      "commentText",
    ],
  ],
  [
    "stockTrends.ts",
    [
      "REGULAR_OPEN",
      "REGULAR_CLOSE",
      "NIGHT_OPEN",
      "EXTENDED_OPEN",
      "SESSIONS",
      "newYorkMinutes",
      "intervalLength",
      "trendSession",
      "newYorkIso",
      "trendPoints",
      "tradingDay",
      "currentTradingDay",
      "trendSegments",
      "augmentTrendWithQuote",
      "trendPath",
    ],
  ],
] as const) {
  test(`${file} formatting matches the Web`, () => {
    const find = (url: URL) => {
      const found = new Map<string, unknown>();
      ts.forEachChild(ast(url), (node) => {
        if (ts.isFunctionDeclaration(node) && node.name)
          found.set(node.name.text, canonical(node));
        if (ts.isVariableStatement(node))
          for (const item of node.declarationList.declarations)
            found.set(item.name.getText(), canonical(item));
      });
      return found;
    };
    const fromWeb = find(new URL(`lib/${file}`, web));
    const fromNative = find(new URL(file, native));
    for (const name of names) {
      assert.ok(fromWeb.has(name), name);
      assert.deepEqual(fromNative.get(name), fromWeb.get(name), name);
    }
  });
}
test("deleted AI drawings are stored the same way on both clients", () => {
  // Only the import of the Drawing type differs.
  const code = (url: URL) =>
    ast(url)
      .statements.filter((node) => !ts.isImportDeclaration(node))
      .map(canonical);
  assert.deepEqual(
    code(new URL("removedAiDrawings.ts", native)),
    code(new URL("components/youtube/removedAiDrawings.ts", web)),
  );
});
test("native stock mentions follow the Web's ticker rules", () => {
  assert.deepEqual(
    canonical(ast(new URL("stockMentions.ts", native))),
    canonical(ast(new URL("lib/markdown/stockMentions.ts", web))),
  );
});
