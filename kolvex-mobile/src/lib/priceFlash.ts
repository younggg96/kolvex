// The tick rule of the Web's PriceFlash (components/ui/price-flash.tsx), taken out of its
// effect so it can be tested: a live value that moves flashes up or down; first data, a
// missing value and a new identity (another symbol or range) never do.

export type FlashMemory = { identity?: string; value?: number };

export type PriceTick = {
  memory: FlashMemory;
  /** The identity changed: stop any flash still fading from the old series. */
  reset: boolean;
  direction?: "up" | "down";
};

export function priceTick(
  last: FlashMemory,
  value: number | null | undefined,
  identity: string | undefined,
): PriceTick {
  const reset = last.identity !== identity;
  const memory: FlashMemory = reset ? { identity } : last;
  if (typeof value !== "number" || !Number.isFinite(value))
    return { memory, reset };
  const before = memory.value;
  const next = { identity, value };
  if (before === undefined || before === value) return { memory: next, reset };
  return { memory: next, reset, direction: value > before ? "up" : "down" };
}
