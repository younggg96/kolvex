export type ChartSpec = {
  type: "bar" | "line";
  title?: string;
  unit?: string;
  items: { label: string; value: number }[];
};

/**
 * The JSON in a ```chart block (the Web's `parseChartSpec`). Anything malformed is null and
 * shows as the original text; a missing value drops its item rather than counting as 0.
 */
export function parseChartSpec(source: string): ChartSpec | null {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const items = (Array.isArray(data.items) ? data.items : [])
    .flatMap((item: unknown) => {
      if (!item || typeof item !== "object") return [];
      const { label, value } = item as { label?: unknown; value?: unknown };
      const number =
        typeof value === "string" && value.trim() ? Number(value) : value;
      return typeof number === "number" && Number.isFinite(number)
        ? [{ label: String(label ?? "").trim() || "—", value: number }]
        : [];
    })
    .slice(0, 24);
  if (items.length < 2) return null;
  return {
    type: data.type === "line" ? "line" : "bar",
    title: typeof data.title === "string" ? data.title : undefined,
    unit: typeof data.unit === "string" ? data.unit : undefined,
    items,
  };
}
