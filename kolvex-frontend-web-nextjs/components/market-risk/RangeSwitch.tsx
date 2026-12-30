import { useCopy } from "@/components/decision/shared";
import { quietTrackClass } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { HISTORY_RANGES, type HistoryRange } from "@/lib/marketRisk";
import { cn } from "@/lib/utils";

/** A page has one range; each section with charts over time shows the same switch. */
export function RangeSwitch({
  range,
  onRange,
  ranges = HISTORY_RANGES,
  fill,
}: {
  range: HistoryRange;
  ranges?: readonly HistoryRange[];
  /** Spans the toolbar row on phones, like the other Markets tabs. */
  fill?: boolean;
  onRange: (range: HistoryRange) => void;
}) {
  const c = useCopy();
  const labels: Record<HistoryRange, string> = {
    "1M": c("1M", "1月"),
    "3M": c("3M", "3月"),
    "6M": c("6M", "6月"),
    "1Y": c("1Y", "1年"),
    "3Y": c("3Y", "3年"),
    MAX: c("Max", "全部"),
  };
  return (
    <SegmentedControl
      size="toolbar"
      className={cn(quietTrackClass, fill && "max-md:flex-1")}
      itemClassName={fill ? "max-md:min-w-0 max-md:flex-1 max-md:px-0" : undefined}
      label={c("History range", "历史区间")}
      options={ranges.map((value) => ({ value, label: labels[value] }))}
      value={range}
      onChange={onRange}
    />
  );
}
