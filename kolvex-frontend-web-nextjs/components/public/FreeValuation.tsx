"use client";
import { useState } from "react";
import { useCopy } from "@/components/decision/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { perShare } from "@/lib/publicDiscovery";

const empty = { eps: "", pe: "", peg: "", growth: "" };
export function FreeValuation() {
  const c = useCopy();
  const [peg, setPeg] = useState(false);
  const [inputs, setInputs] = useState(empty);
  const result = perShare(
    inputs.eps,
    peg ? inputs.peg : inputs.pe,
    peg ? inputs.growth : undefined,
  );
  const fields: Array<[keyof typeof empty, string]> = [
    ["eps", c("Trailing EPS (USD)", "过去 12 个月每股收益（美元）")],
  ];
  if (peg)
    fields.push(
      ["peg", c("Target PEG", "目标 PEG")],
      ["growth", c("Expected annual EPS growth (%)", "预期每股收益年增长率（%）")],
    );
  else fields.push(["pe", c("Target P/E", "目标市盈率（PE）")]);
  const format = (value: number) =>
    value < 1e-8 || value >= 1e15
      ? value.toExponential(3)
      : value.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: Math.abs(value) < 0.01 ? 8 : 2,
        });
  return (
    <div className="grid max-w-4xl items-start gap-8 md:grid-cols-2">
      <div className="space-y-5">
        <div className="flex gap-2">
          {[false, true].map((mode) => (
            <Button
              key={String(mode)}
              aria-pressed={peg === mode}
              variant={peg === mode ? "default" : "outline"}
              onClick={() => setPeg(mode)}
            >
              {mode ? "PEG" : "PE"}
            </Button>
          ))}
        </div>
        {fields.map(([key, label]) => (
          <label key={key} className="block text-sm font-medium">
            {label}
            <Input
              className="mt-2"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              value={inputs[key]}
              onChange={(e) => setInputs({ ...inputs, [key]: e.target.value })}
            />
          </label>
        ))}
        <Button variant="outline" onClick={() => setInputs(empty)}>
          {c("Clear inputs", "清空输入")}
        </Button>
      </div>
      <section className="space-y-4 rounded-2xl bg-muted p-6">
        <h2 className="font-semibold">{c("Estimated value per share", "估算每股价值")}</h2>
        <div aria-live="polite">
          {result ? (
            <>
              <p className="break-all text-3xl font-bold tabular-nums">${format(result.value)}</p>
              {peg && (
                <p className="mt-2">
                  {c("Implied P/E", "隐含市盈率")} {format(result.pe)}
                </p>
              )}
            </>
          ) : (
            <p>
              {fields.some(([k]) => inputs[k] !== "" && Number(inputs[k]) <= 0)
                ? c("All values must be positive.", "所有输入必须大于零。")
                : fields.every(([k]) => inputs[k] !== "")
                  ? c("Please check the input range.", "请检查输入数值范围。")
                  : c("Enter all assumptions to calculate.", "请填入全部参数。")}
            </p>
          )}
        </div>
        <p className="text-sm leading-6">
          {peg
            ? c(
                "Implied P/E = target PEG × annual EPS growth in percentage points. Enter 10 for 10%.",
                "隐含市盈率 = 目标 PEG × 每股收益年增长率的百分数。增长率 10% 时填 10。",
              )
            : c("Choose a target P/E for your scenario.", "请根据你的假设设定目标市盈率。")}{" "}
          {c("Value per share = trailing EPS × P/E.", "每股价值 = 过去 12 个月每股收益 × 市盈率。")}
        </p>
        <p className="text-sm leading-6 text-muted-foreground">
          {c(
            "For positive, stable earnings. Results reflect your assumptions and are not market quotes.",
            "适用于盈利为正且稳定的企业。结果仅反映输入假设，不代表实时行情。",
          )}
        </p>
      </section>
    </div>
  );
}
