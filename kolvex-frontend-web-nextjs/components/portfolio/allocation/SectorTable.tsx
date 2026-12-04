"use client";

import { useTranslation } from "@/lib/i18n";
import React from "react";
import Link from "next/link";
import { TrendingUp, TrendingDown, ChevronRight } from "lucide-react";
import CompanyLogo from "@/components/ui/company-logo";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { SortableHeader } from "@/components/ui/sortable-header";
import { cn } from "@/lib/utils";
import type { SectorTableProps, SortKey } from "./types";
import { formatCurrency } from "@/lib/portfolioApi";
import { withSign } from "@/lib/format";
import { marketStockHref } from "@/lib/stockLinks";

// ================== SECTOR TABLE COMPONENT ==================

export function SectorTable({
  sectorData,
  totalValue,
  isOwner,
  sortKey,
  sortDir,
  onSort,
  hoveredSector,
  setHoveredSector,
  expandedSectors,
  toggleSector,
}: SectorTableProps) {
  const { t } = useTranslation();
  return (
    <Table>
      <TableHeader>
        <TableRow className="border-b border-border hover:bg-transparent">
          <TableHead className="text-left py-2 px-2">{t("portfolio.allocation.name")}</TableHead>
          {isOwner && (
            <>
              <SortableHeader<SortKey>
                label={t("portfolio.allocation.valueInvested")}
                sortKey="value"
                currentSortKey={sortKey}
                sortDirection={sortDir}
                onSort={onSort}
                align="right"
                className="py-2 px-2"
              />
              <SortableHeader<SortKey>
                label={t("portfolio.allocation.gain")}
                sortKey="gain"
                currentSortKey={sortKey}
                sortDirection={sortDir}
                onSort={onSort}
                align="right"
                className="py-2 px-2"
              />
              <SortableHeader<SortKey>
                label={t("portfolio.allocation.share")}
                sortKey="allocation"
                currentSortKey={sortKey}
                sortDirection={sortDir}
                onSort={onSort}
                align="right"
                className="py-2 px-2"
              />
            </>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {sectorData.map((sector) => {
          const isPositive = sector.gain >= 0;
          const allocation = totalValue > 0 ? (sector.value / totalValue) * 100 : 0;
          const isHovered = hoveredSector === sector.name;
          const isExpanded = expandedSectors.has(sector.name);

          return (
            <React.Fragment key={sector.name}>
              {/* Sector Row */}
              <TableRow
                className={cn(
                  "cursor-pointer",
                  // Mirrors the donut/legend highlight, so it uses the neutral
                  // selected surface rather than a green tint that would read
                  // as a performance signal.
                  isHovered || isExpanded ? "bg-secondary hover:bg-secondary" : "",
                )}
                onClick={() => toggleSector(sector.name)}
                onMouseEnter={() => setHoveredSector(sector.name)}
                onMouseLeave={() => setHoveredSector(null)}
              >
                <TableCell className="py-3 px-2">
                  <div className="flex items-center gap-2">
                    <ChevronRight
                      className={cn(
                        "w-4 h-4 text-muted-foreground transition-transform flex-shrink-0",
                        isExpanded && "rotate-90",
                      )}
                    />
                    <div
                      className="w-8 h-8 rounded-2xl flex items-center justify-center flex-shrink-0"
                      style={{
                        backgroundColor: `color-mix(in srgb, ${sector.color} 19%, transparent)`,
                      }}
                    >
                      <div className="w-4 h-4 rounded" style={{ backgroundColor: sector.color }} />
                    </div>
                    <div>
                      <div className="font-medium text-foreground">{sector.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {sector.count} item
                        {sector.count !== 1 ? "s" : ""}
                      </div>
                    </div>
                  </div>
                </TableCell>
                {isOwner && (
                  <>
                    <TableCell className="py-3 px-2 text-right">
                      <div className="font-semibold text-foreground">
                        {formatCurrency(sector.value)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {formatCurrency(sector.invested)}
                      </div>
                    </TableCell>
                    <TableCell className="py-3 px-2 text-right">
                      <div
                        className={cn(
                          "font-medium",
                          isPositive ? "text-positive" : "text-negative",
                        )}
                      >
                        {withSign(sector.gain, formatCurrency, { digits: 2, plus: false })}
                      </div>
                      <div className="flex items-center justify-end gap-0.5">
                        {isPositive ? (
                          <TrendingUp className="w-3 h-3 text-positive" />
                        ) : (
                          <TrendingDown className="w-3 h-3 text-negative" />
                        )}
                        <span
                          className={cn("text-xs", isPositive ? "text-positive" : "text-negative")}
                        >
                          {Math.abs(sector.gainPercent).toFixed(2)}%
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="py-3 px-2 text-right">
                      <span className="font-semibold text-foreground">
                        {allocation.toFixed(2)}%
                      </span>
                    </TableCell>
                  </>
                )}
              </TableRow>

              {/* Expanded Position Rows - showing aggregated positions */}
              {isExpanded &&
                sector.positions.map((aggPos, posIndex) => {
                  const posIsPositive = aggPos.gain >= 0;
                  const posAllocation = totalValue > 0 ? (aggPos.value / totalValue) * 100 : 0;
                  const hasMultiple = aggPos.subPositions.length > 1;
                  // One lean for the option legs when they all point the same way.
                  const biases = new Set(
                    aggPos.subPositions.filter((p) => p.isOption).map((p) => p.optionBias),
                  );
                  const optionLabel =
                    biases.size === 1 && biases.has("bullish")
                      ? t("portfolio.allocation.optionBullish")
                      : biases.size === 1 && biases.has("bearish")
                        ? t("portfolio.allocation.optionBearish")
                        : t("portfolio.allocation.option");

                  return (
                    <TableRow
                      key={`${sector.name}-${aggPos.displaySymbol}-${posIndex}`}
                      className="border-b border-border/50 bg-muted/20 transition-colors hover:bg-foreground/[0.06] dark:bg-muted/10"
                    >
                      <TableCell className="py-2 px-2 pl-12">
                        <div className="flex items-center gap-2">
                          <Link
                            href={marketStockHref(aggPos.displaySymbol)}
                            aria-label={aggPos.displaySymbol}
                            onClick={(event) => event.stopPropagation()}
                            className="rounded-2xl underline-offset-4 hover:opacity-90 focus-visible:outline-none "
                          >
                            <CompanyLogo symbol={aggPos.displaySymbol} size="sm" border="light" />
                          </Link>
                          <div className="flex flex-col">
                            <div className="flex items-center gap-1.5">
                              <Link
                                href={marketStockHref(aggPos.displaySymbol)}
                                onClick={(event) => event.stopPropagation()}
                                className="rounded-sm font-medium text-foreground text-sm underline-offset-4 hover:underline focus-visible:outline-none "
                              >
                                {aggPos.displaySymbol}
                              </Link>
                              {aggPos.hasOptions && aggPos.hasEquity && (
                                <Badge
                                  size="xs"
                                  variant="secondary"
                                  className="!text-[0.5625rem] sm:!text-[0.6875rem]"
                                >
                                  {t("portfolio.allocation.stockAndOption")}
                                </Badge>
                              )}
                              {aggPos.hasOptions && !aggPos.hasEquity && (
                                <Badge
                                  size="xs"
                                  variant="outline"
                                  className="!text-[0.5625rem] sm:!text-[0.6875rem]"
                                >
                                  {optionLabel}
                                </Badge>
                              )}
                              {hasMultiple && (
                                <span className="text-xs text-muted-foreground">
                                  (
                                  {t("portfolio.allocation.positionCount", {
                                    count: String(aggPos.subPositions.length),
                                  })}
                                  )
                                </span>
                              )}
                            </div>
                            {aggPos.securityName && (
                              <span className="text-xs text-muted-foreground truncate w-[5rem] sm:w-full">
                                {aggPos.securityName}
                              </span>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      {isOwner && (
                        <>
                          <TableCell className="py-2 px-2 text-right">
                            <div className="font-medium text-foreground text-sm">
                              {formatCurrency(aggPos.value)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {formatCurrency(aggPos.invested)}
                            </div>
                          </TableCell>
                          <TableCell className="py-2 px-2 text-right">
                            <div
                              className={cn(
                                "font-medium text-sm",
                                posIsPositive ? "text-positive" : "text-negative",
                              )}
                            >
                              {withSign(aggPos.gain, formatCurrency, { digits: 2, plus: false })}
                            </div>
                            <div className="flex items-center justify-end gap-0.5">
                              {posIsPositive ? (
                                <TrendingUp className="w-3 h-3 text-positive" />
                              ) : (
                                <TrendingDown className="w-3 h-3 text-negative" />
                              )}
                              <span
                                className={cn(
                                  "text-xs",
                                  posIsPositive ? "text-positive" : "text-negative",
                                )}
                              >
                                {Math.abs(aggPos.gainPercent).toFixed(2)}%
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="py-2 px-2 text-right">
                            <span className="text-sm text-muted-foreground">
                              {posAllocation.toFixed(2)}%
                            </span>
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                  );
                })}
            </React.Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}

export default SectorTable;
