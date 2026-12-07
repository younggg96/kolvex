// The US market's calendar date, so a request made late in the evening in Asia (or before
// midnight in California) names the same trading day as the backend and the event calendar.
const parts = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "YYYY-MM-DD" in US Eastern time. */
export function easternDate(now: Date = new Date()): string {
  const value = (type: string) =>
    parts.formatToParts(now).find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}
