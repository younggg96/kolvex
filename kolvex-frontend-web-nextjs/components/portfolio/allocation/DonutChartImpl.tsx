"use client";

import { useTranslation } from "@/lib/i18n";
import React from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import type { DonutChartProps, SectorData } from "./types";
import { formatCurrency } from "@/lib/portfolioApi";
import { withSign } from "@/lib/format";

// ================== CUSTOM TOOLTIP ==================

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: SectorData;
  }>;
}

function DonutTooltip({ active, payload }: CustomTooltipProps) {
  const { t } = useTranslation();
  if (!active || !payload || !payload.length) return null;

  const data = payload[0].payload;
  const totalValue = data.value;
  const isPositive = data.gain >= 0;

  return (
    <div className="bg-card-dark border border-border-dark rounded-2xl p-3 shadow-xl min-w-[11.25rem]">
      <div className="flex items-center gap-2 mb-2">
        <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: data.color }} />
        <span className="font-semibold text-white">{data.name}</span>
      </div>
      <div className="space-y-1 text-sm">
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">{t("portfolio.allocation.value")}</span>
          <span className="font-medium text-white">{formatCurrency(totalValue)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">{t("portfolio.stats.positions")}</span>
          <span className="font-medium text-white">{data.count}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">{t("portfolio.transactions.pnl")}</span>
          <span className={`font-medium ${isPositive ? "text-positive" : "text-negative"}`}>
            {withSign(data.gain, formatCurrency)}
          </span>
        </div>
      </div>
    </div>
  );
}

// ================== CUSTOM LABEL ==================

interface CustomLabelProps {
  cx: number;
  cy: number;
  midAngle: number;
  innerRadius: number;
  outerRadius: number;
  percent: number;
  name: string;
}

function renderCustomLabel({
  cx,
  cy,
  midAngle,
  innerRadius,
  outerRadius,
  percent,
}: CustomLabelProps) {
  // Only show label if segment is large enough
  if (percent < 0.05) return null;

  const RADIAN = Math.PI / 180;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);

  return (
    <text
      x={x}
      y={y}
      fill="white"
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={11}
      fontWeight={600}
      className="pointer-events-none select-none"
    >
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  );
}

// ================== DONUT CHART COMPONENT ==================

export function DonutChart({
  sectorData,
  totalValue,
  hoveredSector,
  setHoveredSector,
  toggleSector,
}: DonutChartProps) {
  const { t } = useTranslation();
  // A pie cannot draw a negative slice: sectors that net short stay in the table only.
  const slices = sectorData.filter((sector) => sector.value > 0);
  return (
    <div className="relative w-full aspect-square">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={slices}
            cx="50%"
            cy="50%"
            innerRadius="55%"
            outerRadius="85%"
            paddingAngle={2}
            dataKey="value"
            labelLine={false}
            label={renderCustomLabel}
            onClick={(_, index) => toggleSector(slices[index].name)}
            onMouseEnter={(_, index) => setHoveredSector(slices[index].name)}
            onMouseLeave={() => setHoveredSector(null)}
          >
            {slices.map((entry, index) => (
              <Cell
                key={`cell-${index}`}
                fill={entry.color}
                stroke="transparent"
                strokeWidth={0}
                style={{
                  opacity: hoveredSector === null || hoveredSector === entry.name ? 1 : 0.4,
                  transition: "opacity 0.2s ease",
                  cursor: "pointer",
                }}
              />
            ))}
          </Pie>
          <Tooltip
            content={<DonutTooltip />}
            wrapperStyle={{ zIndex: 100 }}
            position={{ x: 10, y: 10 }}
          />
        </PieChart>
      </ResponsiveContainer>
      {/* Center Text */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-xs text-muted-foreground">{t("portfolio.stats.totalValue")}</span>
        <span className="text-xl font-bold text-foreground">{formatCurrency(totalValue)}</span>
      </div>
    </div>
  );
}

export default DonutChart;
