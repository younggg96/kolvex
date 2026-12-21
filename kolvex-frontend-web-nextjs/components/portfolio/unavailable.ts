/** A field the owner keeps private comes back as "***"; one nobody has comes back empty. */
export const MASKED = "***";

/** True when a field can't be shown, whether private or missing. */
export const isHiddenValue = (val: unknown): val is string =>
  val === MASKED || val === null || val === undefined;

/** What stands in for fields that can't be shown: "***" if any is private, "—" if missing. */
export function unavailable(...values: unknown[]): string {
  return values.some((val) => val === MASKED) ? MASKED : "—";
}
