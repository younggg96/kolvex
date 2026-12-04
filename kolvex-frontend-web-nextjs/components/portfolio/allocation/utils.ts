// ================== OPTION PARSING ==================

// OCC symbol: root, YYMMDD, C/P, strike x 1000. Brokers may or may not pad the root
// with spaces: "SOFI 270115C00022000" and "SOFI270115C00022000" are the same contract.
const OCC_SYMBOL = /^([A-Z][A-Z0-9.]{0,5})\s*\d{6}([CP])\d{8}$/i;

/**
 * Parse option symbol to extract call/put type
 * Example: "SOFI 270115C00022000" -> { type: "call" }
 */
export function parseOptionSymbol(symbol: string): { type: "call" | "put" } | null {
  const match = symbol.trim().match(OCC_SYMBOL);
  if (match) {
    return { type: match[2].toUpperCase() === "C" ? "call" : "put" };
  }
  return null;
}

/**
 * Extract the underlying symbol from an option symbol
 * Example: "SOFI 270115C00022000" -> "SOFI"
 */
export function getUnderlyingSymbol(
  symbol: string,
  underlyingSymbol?: string,
  isOption?: boolean,
): string {
  if (!isOption) return symbol;
  if (underlyingSymbol) return underlyingSymbol;
  // Fallback: the root of the OCC symbol
  const match = symbol.trim().match(OCC_SYMBOL);
  return match ? match[1].toUpperCase() : symbol.split(" ")[0];
}

export type OptionBias = "bullish" | "bearish";

/**
 * Which way an option position leans on its underlying:
 * long call and short put are bullish, long put and short call are bearish.
 */
export function optionBias(
  type: "call" | "put" | null | undefined,
  units: number,
): OptionBias | undefined {
  if (!type || !units) return undefined;
  return (type === "call") === units > 0 ? "bullish" : "bearish";
}

/** Call/put from the position's own field, else from its OCC symbol. */
export function optionTypeOf(position: {
  option_type?: string | null;
  symbol: string;
}): "call" | "put" | undefined {
  const own = String(position.option_type || "").toLowerCase();
  if (own === "call" || own === "put") return own;
  return parseOptionSymbol(position.symbol)?.type;
}
