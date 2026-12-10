// The weekly free model allowance (docs/free-llm-allowance.md): users without their own key
// chat with `deepseek-flash` on the server key. Types follow the Web's
// lib/api/userApiKeysApi.ts. Users see tokens and a share, never money.
import { MODEL_CONFIGS, providerId } from "./aiModels";
import type { TokenUsage } from "./tokenUsage";

export interface FreeAllowance {
  model: string;
  /** Share of the week's allowance used, 0–100, rounded up. */
  used_percent: number;
  exhausted: boolean;
  resets_at: string;
  /** Real counts from the server ledger; null when it cannot be read. */
  tokens: Omit<TokenUsage, "incomplete"> | null;
}

export interface AvailableProviders {
  /** Providers with the user's own keys. */
  available_providers: string[];
  /** Models usable without the user's own key (empty when the server offers none). */
  free_models?: string[];
  /** Null when the allowance cannot be read right now. */
  free_allowance?: FreeAllowance | null;
}

/** The Web's useAvailableProviders: a spent allowance takes the free model out of the picker. */
export function modelAccess(data: AvailableProviders | undefined) {
  const own = data?.available_providers ?? [];
  const allowance = data?.free_allowance ?? null;
  const freeModels = allowance?.exhausted ? [] : (data?.free_models ?? []);
  const ownKey = (id: string) => {
    const config = MODEL_CONFIGS.find((m) => m.id === id);
    return !!config && own.includes(providerId[config.provider]);
  };
  return {
    allowance: data?.free_models?.length ? allowance : null,
    /** The Web's isModelUsable: the user's own key, or the free model. */
    usable: (id: string) => freeModels.includes(id) || ownKey(id),
    /** Shown with the 免费 badge: the free model, when the user has no key of their own for it. */
    isFree: (id: string) => allowance?.model === id && !ownKey(id),
    /** The Web's getFirstAvailableModelId: a model on the user's own key first, then the free one. */
    first: () =>
      (
        MODEL_CONFIGS.find((m) => ownKey(m.id)) ??
        MODEL_CONFIGS.find((m) => freeModels.includes(m.id))
      )?.id ?? null,
  };
}

/** Backend codes (a 429 / 503 detail or a stream error `code`) for the free allowance. */
export const FREE_QUOTA_ERRORS: Record<string, string> = {
  free_quota_exceeded:
    "本周免费额度已用完，每周一 0 点（北京时间）重置；也可以在设置中添加自己的 API 密钥。",
  free_quota_unavailable: "暂时无法确认免费额度，请稍后再试。",
};

/** A chat turn refused or ended by the free allowance; its message is shown as is. */
export class FreeQuotaError extends Error {}

export function freeQuotaError(code: string | undefined) {
  const message = code ? FREE_QUOTA_ERRORS[code] : undefined;
  return message ? new FreeQuotaError(message) : undefined;
}
