/** Shapes and derivations for the admin growth dashboard (`GET /api/v1/admin/growth`). */
export type GrowthStat = { name: string; count: number };
export type GrowthMetric = "view" | "visitors" | "new" | "signup" | "download" | "share";
/** Counters are absent on a date with no recorded traffic, which is not the same as 0. */
export type GrowthDay = { date: string } & Partial<Record<GrowthMetric, number>>;
export type GrowthConversion = GrowthStat & { signups: number };

export type GrowthTrendRow = GrowthDay & { returning?: number };

/** Oldest first, with visitors split into first-time and returning browsers. */
export function growthTrend(days: GrowthDay[]): GrowthTrendRow[] {
  return [...days]
    .reverse()
    .map((day) =>
      day.visitors === undefined
        ? day
        : { ...day, returning: Math.max(0, day.visitors - (day.new ?? 0)) },
    );
}

export type ChannelRow = {
  name: string;
  views: number;
  visitors: number;
  signups: number;
  /** Signup visitors ÷ visitors in percent; null without visitors. */
  rate: number | null;
};

/** One row per channel from the separate view and conversion lists, most views first. */
export function channelRows(views: GrowthStat[], conversion: GrowthConversion[]): ChannelRow[] {
  const names = [...new Set([...views, ...conversion].map((row) => row.name))];
  return names
    .map((name) => {
      const audience = conversion.find((row) => row.name === name);
      const visitors = audience?.count ?? 0;
      const signups = audience?.signups ?? 0;
      return {
        name,
        views: views.find((row) => row.name === name)?.count ?? 0,
        visitors,
        signups,
        rate: visitors ? (100 * signups) / visitors : null,
      };
    })
    .sort((a, b) => b.views - a.views || b.visitors - a.visitors);
}

/** Bar length in percent of the longest bar; a non-zero value never disappears. */
export function barWidth(value: number, max: number): number {
  return value > 0 && max > 0 ? Math.max(1, (100 * value) / max) : 0;
}
