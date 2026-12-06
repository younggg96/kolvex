import { signedPercent } from "@/lib/format";

/** Return % with sign and direction colour; "—" when unknown. */
export function ReturnPercent({ value }: { value: number | null | undefined }) {
  const tone =
    value == null || Math.abs(value) < 0.005
      ? "text-muted-foreground"
      : value > 0
        ? "text-positive"
        : "text-negative";
  return <span className={`font-medium tabular-nums ${tone}`}>{signedPercent(value)}</span>;
}
