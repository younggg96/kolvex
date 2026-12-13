import prompts from "./portfolioPrompts.json";
/**
 * Manual portfolio import: the prompt users hand to an external assistant
 * (Codex, Muse, …) and the parser that checks what it returns before upload.
 * Rules here mirror kolvex-backend-py/app/services/portfolio/manual_import.py.
 */

export const MANUAL_IMPORT_FORMAT_VERSION = 1;
export const MAX_IMPORT_ACCOUNTS = 20;
export const MAX_IMPORT_POSITIONS = 1000;

export interface ManualImportPosition {
  symbol: string;
  name?: string;
  type: "equity" | "option";
  quantity: number;
  average_cost?: number;
  price?: number;
  currency: string;
  underlying?: string;
  option_type?: "call" | "put";
  strike?: number;
  expiration?: string;
}

export interface ManualImportAccount {
  name: string;
  brokerage?: string;
  positions: ManualImportPosition[];
}

export interface ManualImportPayload {
  as_of?: string;
  accounts: ManualImportAccount[];
}

export type ManualImportIssueCode =
  | "empty"
  | "invalidJson"
  | "noAccounts"
  | "tooManyAccounts"
  | "tooManyPositions"
  | "accountName"
  | "duplicateAccount"
  | "noPositions"
  | "symbol"
  | "quantity"
  | "number"
  | "optionFields"
  | "duplicatePosition";

export interface ManualImportIssue {
  code: ManualImportIssueCode;
  account?: string;
  symbol?: string;
  field?: string;
}

export type ManualImportParseResult =
  | { ok: true; payload: ManualImportPayload; notes: string[] }
  | { ok: false; issues: ManualImportIssue[] };

const EQUITY_SYMBOL = /^[A-Z0-9][A-Z0-9.\-/]{0,15}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Pull the JSON object out of a reply that may include code fences or prose. */
export function extractJsonText(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  return start >= 0 && end > start ? body.slice(start, end + 1) : body;
}

function toNumber(value: unknown): number | undefined | null {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const cleaned = value.replace(/[,$\s]/g, "");
    const parsed = Number(cleaned);
    return cleaned && Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** Same contract symbol the backend stores, so duplicates are caught before upload. */
export function optionContractSymbol(
  underlying: string,
  expiration: string,
  optionType: "call" | "put",
  strike: number,
): string {
  const [year, month, day] = expiration.split("-");
  const strikeCode = String(Math.round(strike * 1000)).padStart(8, "0");
  return `${underlying}${year.slice(2)}${month}${day}${optionType === "call" ? "C" : "P"}${strikeCode}`;
}

function parsePosition(
  raw: unknown,
  account: string,
  issues: ManualImportIssue[],
): ManualImportPosition | null {
  if (!raw || typeof raw !== "object") {
    issues.push({ code: "symbol", account });
    return null;
  }
  const row = raw as Record<string, unknown>;
  const symbol = (text(row.symbol) || "").toUpperCase();
  const type = text(row.type)?.toLowerCase() === "option" ? "option" : "equity";
  const before = issues.length;

  if (!symbol || (type === "equity" && !EQUITY_SYMBOL.test(symbol))) {
    issues.push({ code: "symbol", account, symbol: symbol || undefined });
  }
  const quantity = toNumber(row.quantity);
  if (quantity === undefined || quantity === null || quantity === 0) {
    issues.push({ code: "quantity", account, symbol });
  }
  const averageCost = toNumber(row.average_cost);
  if (averageCost === null || (averageCost !== undefined && averageCost < 0)) {
    issues.push({ code: "number", account, symbol, field: "average_cost" });
  }
  const price = toNumber(row.price);
  if (price === null || (price !== undefined && price <= 0)) {
    issues.push({ code: "number", account, symbol, field: "price" });
  }

  const position: ManualImportPosition = {
    symbol,
    type,
    quantity: quantity ?? 0,
    currency: (text(row.currency) || "USD").toUpperCase(),
  };
  const name = text(row.name);
  if (name) position.name = name;
  if (typeof averageCost === "number") position.average_cost = averageCost;
  if (typeof price === "number") position.price = price;

  if (type === "option") {
    const underlying = text(row.underlying)?.toUpperCase();
    const optionRaw = text(row.option_type)?.toLowerCase();
    const optionType =
      optionRaw === "call" || optionRaw === "c"
        ? "call"
        : optionRaw === "put" || optionRaw === "p"
          ? "put"
          : undefined;
    const strike = toNumber(row.strike);
    const expiration = text(row.expiration);
    if (
      !underlying ||
      !optionType ||
      typeof strike !== "number" ||
      strike <= 0 ||
      !expiration ||
      !ISO_DATE.test(expiration)
    ) {
      issues.push({ code: "optionFields", account, symbol });
    } else {
      Object.assign(position, {
        underlying,
        option_type: optionType,
        strike,
        expiration,
      });
    }
  }
  return issues.length === before ? position : null;
}

export function parseManualImport(input: string): ManualImportParseResult {
  if (!input.trim()) return { ok: false, issues: [{ code: "empty" }] };

  let data: unknown;
  try {
    data = JSON.parse(extractJsonText(input));
  } catch {
    return { ok: false, issues: [{ code: "invalidJson" }] };
  }
  const root = (data && typeof data === "object" ? data : {}) as Record<
    string,
    unknown
  >;
  const rawAccounts = Array.isArray(root.accounts) ? root.accounts : [];
  if (rawAccounts.length === 0)
    return { ok: false, issues: [{ code: "noAccounts" }] };
  if (rawAccounts.length > MAX_IMPORT_ACCOUNTS) {
    return { ok: false, issues: [{ code: "tooManyAccounts" }] };
  }

  const issues: ManualImportIssue[] = [];
  const accounts: ManualImportAccount[] = [];
  const accountNames = new Set<string>();
  let total = 0;

  rawAccounts.forEach((rawAccount, index) => {
    const row = (
      rawAccount && typeof rawAccount === "object" ? rawAccount : {}
    ) as Record<string, unknown>;
    const name = text(row.name);
    const label = name || `#${index + 1}`;
    if (!name) issues.push({ code: "accountName", account: label });
    else if (accountNames.has(name.toLowerCase())) {
      issues.push({ code: "duplicateAccount", account: name });
    } else accountNames.add(name.toLowerCase());

    const rawPositions = Array.isArray(row.positions) ? row.positions : [];
    if (rawPositions.length === 0)
      issues.push({ code: "noPositions", account: label });
    total += rawPositions.length;

    const positions: ManualImportPosition[] = [];
    const seen = new Set<string>();
    for (const rawPosition of rawPositions) {
      const position = parsePosition(rawPosition, label, issues);
      if (!position) continue;
      const key =
        position.type === "option"
          ? `O:${optionContractSymbol(position.underlying!, position.expiration!, position.option_type!, position.strike!)}`
          : `E:${position.symbol}`;
      if (seen.has(key)) {
        issues.push({
          code: "duplicatePosition",
          account: label,
          symbol: position.symbol,
        });
        continue;
      }
      seen.add(key);
      positions.push(position);
    }
    const account: ManualImportAccount = { name: name || label, positions };
    const brokerage = text(row.brokerage);
    if (brokerage) account.brokerage = brokerage;
    accounts.push(account);
  });

  if (total > MAX_IMPORT_POSITIONS) issues.push({ code: "tooManyPositions" });
  if (issues.length > 0) return { ok: false, issues };

  const payload: ManualImportPayload = { accounts };
  const asOf = text(root.as_of);
  if (asOf && ISO_DATE.test(asOf)) payload.as_of = asOf;
  const notes = Array.isArray(root.notes)
    ? root.notes.filter(
        (note): note is string => typeof note === "string" && !!note.trim(),
      )
    : [];
  return { ok: true, payload, notes };
}

export function buildManualImportPrompt(locale: string): string {
  return locale.toLowerCase().startsWith("zh") ? prompts.ZH : prompts.EN;
}

export interface ManualImportSummary {
  accounts: number;
  positions: number;
  options: number;
  withoutPrice: number;
  symbols: string[];
}

export function summarizeManualImport(
  payload: ManualImportPayload,
): ManualImportSummary {
  const positions = payload.accounts.flatMap((account) => account.positions);
  return {
    accounts: payload.accounts.length,
    positions: positions.length,
    options: positions.filter((position) => position.type === "option").length,
    withoutPrice: positions.filter((position) => position.price === undefined)
      .length,
    symbols: [
      ...new Set(
        positions.map((position) => position.underlying || position.symbol),
      ),
    ],
  };
}
