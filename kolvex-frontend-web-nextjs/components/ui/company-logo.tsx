"use client";

import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

/** Financial Modeling Prep 图片 URL 基础路径 */
const FMP_IMAGE_BASE_URL = "https://financialmodelingprep.com/image-stock";

/**
 * "blank": a successful response with nothing drawn in it. "white": white artwork on
 * transparency (Nike, Visa, Boeing), which needs a dark circle to be seen.
 */
function logoKind(image: HTMLImageElement): "blank" | "white" | "normal" {
  if (!image.naturalWidth || !image.naturalHeight) return "blank";

  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return "normal";

  try {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let solid = 0;
    let clear = 0;
    for (let i = 0; i < data.length; i += 4) {
      // Composite against the white logo background, including transparent pixels.
      const alpha = data[i + 3] / 255;
      if (
        [data[i], data[i + 1], data[i + 2]].some(
          (channel) => channel * alpha + 255 * (1 - alpha) < 245,
        )
      )
        return "normal";
      if (alpha > 0.5) solid++;
      else if (alpha < 0.1) clear++;
    }
    return solid > 10 && clear > 10 ? "white" : "blank";
  } catch {
    // Unoptimized cross-origin images may not permit reading their pixels.
    return "normal";
  }
}

/** FMP file name for a symbol, or null when the symbol cannot have a company logo (indexes, futures, FX). */
function fmpLogoKey(symbol: string): string | null {
  if (!symbol || /[\^=/\s]/.test(symbol)) return null;
  const crypto = symbol.match(/^([A-Z0-9]+)-USD$/);
  if (crypto) return `${crypto[1]}USD`;
  return symbol.replace(/\./g, "-");
}

interface CompanyLogoProps {
  /** Stock symbol (用于生成图片 URL 和 fallback 显示) */
  symbol: string;
  /** Company name for alt text */
  name?: string;
  /** Size variant */
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  /** Custom size in pixels (overrides size variant) */
  customSize?: number;
  /** Shape variant (company logos are circular by default) */
  shape?: "square" | "circle";
  /** Border style */
  border?: "none" | "light" | "normal" | "heavy";
  /** Border color variant */
  borderColor?: "gray" | "primary" | "orange" | "custom";
  /** Custom border color class */
  customBorderColor?: string;
  /** Background color */
  bgColor?: string;
  /** Text color for fallback */
  textColor?: string;
  /**
   * Load the logo straight from FMP (default). The source PNGs are 1–11 KB and CORS-enabled,
   * so running them through Vercel image optimization only spends the Hobby transform quota.
   */
  unoptimized?: boolean;
  /** Additional container classes */
  className?: string;
  /** Additional image classes */
  imageClassName?: string;
}

/** Holds a larger list-row logo to the 32px every list uses on phones. */
export const phoneListLogoClass = "max-md:max-h-8 max-md:max-w-8 max-md:!p-1";

const sizeMap = {
  xs: { px: 20, padding: 2, chars: 1 },
  sm: { px: 32, padding: 4, chars: 3 },
  md: { px: 40, padding: 5, chars: 4 },
  lg: { px: 48, padding: 6, chars: 4 },
  xl: { px: 64, padding: 8, chars: 4 },
};

const shapeMap = {
  square: "rounded-none",
  circle: "rounded-full",
};

const borderMap = {
  none: "border-0",
  light: "border",
  normal: "border-2",
  heavy: "border-4",
};

const borderColorMap = {
  gray: "border-border",
  primary: "border-primary/20 dark:border-primary/40",
  orange: "border-warning/30",
  custom: "",
};

/**
 * CompanyLogo - 统一的公司 Logo 组件
 *
 * 用于显示公司 logo，支持多种尺寸、形状、边框样式
 * 图片自动从 Financial Modeling Prep 获取
 * 当图片加载失败时，显示按尺寸截短的股票代码作为回退
 *
 * @example
 * ```tsx
 * <CompanyLogo symbol="AAPL" name="Apple Inc." size="md" />
 * ```
 */
export default function CompanyLogo({
  symbol,
  name,
  size = "md",
  customSize,
  shape = "circle",
  border = "light",
  borderColor = "gray",
  customBorderColor,
  bgColor = "bg-white",
  textColor = "text-muted-foreground",
  unoptimized = true,
  className = "",
  imageClassName = "",
}: CompanyLogoProps) {
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const [whiteLogoUrl, setWhiteLogoUrl] = useState<string | null>(null);

  const abbreviation = symbol.trim().toUpperCase();
  const logoKey = fmpLogoKey(abbreviation);
  const logoUrl = logoKey ? `${FMP_IMAGE_BASE_URL}/${logoKey}.png` : "";
  const hasError = !logoUrl || failedLogoUrl === logoUrl;

  const preset = sizeMap[size];
  const px = customSize || preset.px;
  const chars = customSize ? (px < 28 ? 1 : px < 36 ? 3 : 4) : preset.chars;
  const cleanSymbol = abbreviation.replace(/[^A-Z0-9]/g, "");
  const fallbackText = (cleanSymbol.length <= chars ? cleanSymbol : cleanSymbol.slice(0, 1)) || "?";

  return (
    <span
      title={name || abbreviation}
      style={{
        width: `${px / 16}rem`,
        height: `${px / 16}rem`,
        padding: `${(hasError ? 0 : customSize ? Math.round(px / 8) : preset.padding) / 16}rem`,
      }}
      className={cn(
        "relative flex flex-shrink-0 items-center justify-center overflow-hidden",
        hasError ? "bg-muted" : whiteLogoUrl === logoUrl ? "bg-neutral-900" : bgColor,
        shapeMap[shape],
        borderMap[border],
        customBorderColor || borderColorMap[borderColor],
        className,
      )}
    >
      {!hasError ? (
        <Image
          key={logoUrl}
          src={logoUrl}
          alt={name || abbreviation}
          width={px}
          height={px}
          className={cn("h-full w-full object-contain", imageClassName)}
          unoptimized={unoptimized}
          // FMP sends `Access-Control-Allow-Origin: *`; anonymous CORS lets logoKind read pixels.
          crossOrigin={unoptimized ? "anonymous" : undefined}
          onError={() => setFailedLogoUrl(logoUrl)}
          onLoad={(event) => {
            const kind = logoKind(event.currentTarget);
            if (kind === "blank") setFailedLogoUrl(logoUrl);
            if (kind === "white") setWhiteLogoUrl(logoUrl);
          }}
          loading="lazy"
          quality={85}
        />
      ) : (
        <span
          style={{
            fontSize: `${Math.max(9, Math.round(px / (fallbackText.length > 2 ? 3.6 : 2.6))) / 16}rem`,
          }}
          className={cn("font-semibold leading-none tracking-tight", textColor)}
        >
          {fallbackText}
        </span>
      )}
    </span>
  );
}
