import { useMemo, useState } from "react";
import { View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { usePreferences } from "../../state/Preferences";
import { useAuth } from "../../state/Auth";
import { apiRequest } from "../../lib/http";
import { exportCSV, exportText } from "../../lib/exportFile";
import { useMutation } from "../../lib/useMutation";
import { exportRows, portfolioCSV, type Account } from "../../lib/portfolio";
import {
  parseManualImport,
  summarizeManualImport,
  buildManualImportPrompt,
  type ManualImportIssueCode,
} from "../../lib/portfolioManualImport";
import { Button, Copy } from "../UI";
import { Field } from "../Content";
import { Sheet } from "../PaperTrading";
import { line, Figures } from "./Shared";

export type Action = "import" | "export" | "clear" | Account;
const reasons: Record<ManualImportIssueCode, string> = {
  empty: "请粘贴持仓 JSON",
  invalidJson: "JSON 格式不正确",
  noAccounts: "缺少账户",
  tooManyAccounts: "最多 20 个账户",
  tooManyPositions: "最多 1000 条持仓",
  accountName: "请填写账户名称",
  duplicateAccount: "账户名称重复",
  noPositions: "该账户缺少持仓",
  symbol: "股票代码不正确",
  quantity: "持仓数量不正确",
  number: "数值格式不正确",
  optionFields: "请检查期权合约信息",
  duplicatePosition: "持仓重复",
};
export function Manage({
  action,
  accounts,
  close,
  updated,
}: {
  action: Action;
  accounts: Account[];
  close: () => void;
  updated: (missing: string[]) => void;
}) {
  const user = useAuth().session!.user.id;
  const { locale } = usePreferences();
  const [input, set] = useState("");
  const [preview, confirm] = useState(false);
  const [copied, mark] = useState(false);
  const parsed = useMemo(
    () => (input.trim() ? parseManualImport(input) : null),
    [input],
  );
  const summary = parsed?.ok ? summarizeManualImport(parsed.payload) : null;
  const task = useMutation();
  const title =
    action === "import"
      ? "手动导入"
      : action === "export"
        ? "导出持仓"
        : action === "clear"
          ? "清空手动持仓"
          : "移除账户";
  const options = { authenticated: true, expectedUser: user };
  return (
    <Sheet visible title={title} locked={task.busy} onClose={close}>
      {action === "import" ? (
        <>
          <Copy size={14}>
            复制提示词交给你的助手整理持仓，再将完整 JSON 粘贴到下方。
          </Copy>
          <Button
            disabled={task.busy}
            onPress={() =>
              task.run(async () => {
                await Clipboard.setStringAsync(buildManualImportPrompt(locale));
                mark(true);
              })
            }
          >
            {copied ? "已复制" : "复制提示词"}
          </Button>
          <Field
            label="持仓 JSON"
            multiline
            editable={!task.busy}
            autoCorrect={false}
            autoCapitalize="none"
            value={input}
            onChangeText={(v) => {
              set(v);
              confirm(false);
            }}
            style={{ height: 155, textAlignVertical: "top" }}
          />
          {parsed &&
            !parsed.ok &&
            parsed.issues.slice(0, 6).map((issue, i) => (
              <Copy key={i} size={14}>
                {reasons[issue.code]} ·{" "}
                {[issue.account, issue.symbol, issue.field]
                  .filter(Boolean)
                  .join(" ")}
              </Copy>
            ))}
          {parsed?.ok && summary && (
            <>
              <Figures
                items={[
                  ["账户", summary.accounts],
                  ["持仓", summary.positions],
                  ["期权", summary.options],
                  ["未提供价格", summary.withoutPrice],
                ]}
              />
              <Copy localize={false} size={14}>
                {summary.symbols.join(" · ")}
              </Copy>
              {parsed.notes.map((n, i) => (
                <Copy localize={false} key={i} muted size={13}>
                  {n}
                </Copy>
              ))}
              <Copy>此次导入会替换所有手动持仓，不影响 Plaid 账户。</Copy>
              <Button
                disabled={task.busy}
                variant="primary"
                onPress={() => {
                  if (!preview) {
                    confirm(true);
                    return;
                  }
                  task.run(async (signal) => {
                    const r = await apiRequest<{
                      success: boolean;
                      unpriced_symbols: string[];
                    }>("/portfolio/manual-import", {
                      ...options,
                      signal,
                      method: "POST",
                      body: parsed.payload,
                      timeout: 60000,
                    });
                    if (!r.success)
                      throw new Error("导入未完成，请刷新后核对。");
                    updated(r.unpriced_symbols ?? []);
                  });
                }}
              >
                {preview ? "确认替换并导入" : "导入持仓"}
              </Button>
            </>
          )}
        </>
      ) : action === "export" ? (
        <>
          <Copy>导出文件包含账户名称、持仓和盈亏，请妥善保管。</Copy>
          <View style={line}>
            {["CSV", "JSON"].map((format) => (
              <Button
                key={format}
                disabled={task.busy}
                onPress={() =>
                  task.run(async () => {
                    const rows = exportRows(accounts);
                    const name =
                      "holdings_" + new Date().toISOString().slice(0, 10);
                    if (format === "CSV")
                      await exportCSV(name, portfolioCSV(rows));
                    else
                      await exportText(
                        name,
                        "json",
                        "application/json",
                        "public.json",
                        JSON.stringify(rows, null, 2),
                      );
                    close();
                  })
                }
              >
                {format}
              </Button>
            ))}
          </View>
        </>
      ) : (
        <>
          {action === "clear" ? (
            <Copy>将清空所有手动导入的账户和持仓。此操作无法撤销。</Copy>
          ) : (
            <>
              <Copy bold localize={false}>
                {action.account_name || action.brokerage_name}
              </Copy>
              <Copy>将移除此账户和全部持仓。此操作无法撤销。</Copy>
              {action.source === "plaid" && (
                <Copy muted>Plaid 后续同步会跳过此账户。</Copy>
              )}
            </>
          )}
          <Button
            disabled={task.busy}
            onPress={() =>
              task.run(async (signal) => {
                const path =
                  action === "clear"
                    ? "/portfolio/manual-import"
                    : "/portfolio/accounts/" + encodeURIComponent(action.id);
                const r = await apiRequest<{ success: boolean }>(path, {
                  ...options,
                  signal,
                  method: "DELETE",
                });
                if (!r.success)
                  throw new Error("操作未确认，请刷新后核对，勿重复提交。");
                updated([]);
              })
            }
          >
            {action === "clear" ? "确认清空" : "确认移除"}
          </Button>
        </>
      )}
      {!!task.error && <Copy>{task.error}</Copy>}
    </Sheet>
  );
}
