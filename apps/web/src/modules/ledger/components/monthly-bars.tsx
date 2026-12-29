"use client";

import { useState } from "react";

import { interpolateAll } from "@/lib/interpolate";

import type { MonthlyBarPointView } from "../overview-page-props";
import { t } from "../strings";

const PLOT_HEIGHT = 110;
const PLOT_TOP = 36;
const AXIS_HEIGHT = 24;
const LABEL_LINE = 13;
const AXIS_SLOTS = 6;
const GRID_FRACTIONS = [0, 0.25, 0.5, 0.75, 1];

// Percentages of one month's slot, so the bars follow the chart's width while
// the text inside the same SVG keeps its size.
const BAR_WIDTH = "32%";
const INCOME_X = "16%";
const SPENDING_X = "52%";

function barHeight(value: number, maxValue: number): number {
  if (maxValue <= 0) return 0;
  return (Math.max(value, 0) / maxValue) * PLOT_HEIGHT;
}

function SeriesName({ series, amount }: { series: "income" | "spending"; amount: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        aria-hidden
        className={`${series === "income" ? "bg-chart-1" : "bg-chart-2"} size-2 rounded-full`}
      />
      {t.overview.chart[series]}
      <span className="text-foreground tabular-nums">{amount}</span>
    </span>
  );
}

// Right-aligned on the chart's edge and stacked above the taller bar, so the
// two can neither meet each other nor be cut at any width.
function LastMonthLabel({ y, fill, label }: { y: number; fill: string; label: string }) {
  return (
    <>
      <text x="100%" dx={-11} y={y} textAnchor="end" fontSize={11} fill="var(--ink)">
        {label}
      </text>
      <circle cx="100%" cy={y - 4} r={3} transform="translate(-4 0)" fill={fill} />
    </>
  );
}

export function MonthlyBars({ points }: { points: MonthlyBarPointView[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const plotBottom = PLOT_TOP + PLOT_HEIGHT;
  const height = plotBottom + AXIS_HEIGHT;
  const slots = Math.max(points.length, AXIS_SLOTS);
  const slotPercent = 100 / slots;
  const maxValue = points.reduce(
    (top, point) => Math.max(top, point.incomeCentavos, point.spendingCentavos),
    0,
  );
  const accessibleName = interpolateAll(
    points.length === 1 ? t.overview.chart.accessibleNameOne : t.overview.chart.accessibleName,
    {
      from: points[0]?.monthLabel ?? "",
      to: points[points.length - 1]?.monthLabel ?? "",
    },
  );
  const shown = points.find((point) => point.month === picked) ?? points.at(-1);

  return (
    <div>
      {shown ? (
        <div data-testid="chart-readout" className="text-muted-foreground mb-3 text-[12px]">
          <p>{shown.monthLabel}</p>
          <p className="flex flex-wrap items-center gap-x-4">
            <SeriesName series="income" amount={shown.incomeAmountLabel} />
            <SeriesName series="spending" amount={shown.spendingAmountLabel} />
          </p>
        </div>
      ) : null}
      <div className="relative">
        <svg role="img" aria-label={accessibleName} width="100%" height={height} className="block">
          {GRID_FRACTIONS.map((fraction) => {
            const y = plotBottom - fraction * PLOT_HEIGHT;
            return <line key={fraction} x1={0} x2="100%" y1={y} y2={y} stroke="var(--line-soft)" />;
          })}
          {points.map((point, index) => {
            const incomeHeight = barHeight(point.incomeCentavos, maxValue);
            const spendingHeight = barHeight(point.spendingCentavos, maxValue);
            const labelsBottom = plotBottom - Math.max(incomeHeight, spendingHeight) - 6;
            const isLast = index === points.length - 1;
            return (
              <svg
                key={point.month}
                x={`${String(index * slotPercent)}%`}
                width={`${String(slotPercent)}%`}
                height={height}
                overflow="visible"
              >
                <rect
                  className="chart-bar"
                  x={INCOME_X}
                  y={plotBottom - incomeHeight}
                  width={BAR_WIDTH}
                  height={Math.max(incomeHeight, 1)}
                  rx={4}
                  fill="var(--chart-1)"
                />
                <rect
                  className="chart-bar"
                  x={SPENDING_X}
                  y={plotBottom - spendingHeight}
                  width={BAR_WIDTH}
                  height={Math.max(spendingHeight, 1)}
                  rx={4}
                  fill="var(--chart-2)"
                />
                {isLast ? (
                  <>
                    <LastMonthLabel
                      y={labelsBottom - LABEL_LINE}
                      fill="var(--chart-1)"
                      label={point.incomeCompactLabel}
                    />
                    <LastMonthLabel
                      y={labelsBottom}
                      fill="var(--chart-2)"
                      label={point.spendingCompactLabel}
                    />
                  </>
                ) : null}
                <text
                  x="50%"
                  y={plotBottom + 18}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--muted)"
                >
                  {point.shortLabel}
                </text>
              </svg>
            );
          })}
        </svg>
        <div
          className="absolute inset-0 grid"
          style={{ gridTemplateColumns: `repeat(${String(slots)}, minmax(0, 1fr))` }}
        >
          {points.map((point) => (
            <button
              key={point.month}
              type="button"
              aria-label={interpolateAll(t.overview.chart.monthValues, {
                month: point.monthLabel,
                income: point.incomeAmountLabel,
                spending: point.spendingAmountLabel,
              })}
              aria-pressed={point.month === shown?.month}
              className="focus-visible:ring-ring/50 hover:bg-foreground/5 aria-pressed:bg-foreground/5 cursor-pointer rounded-sm outline-none focus-visible:ring-3"
              onMouseEnter={() => {
                setPicked(point.month);
              }}
              onFocus={() => {
                setPicked(point.month);
              }}
              onClick={() => {
                setPicked(point.month);
              }}
            />
          ))}
        </div>
      </div>
      <div className="sr-only">
        <table>
          <caption>{accessibleName}</caption>
          <thead>
            <tr>
              <th>{t.overview.chart.month}</th>
              <th>{t.overview.chart.income}</th>
              <th>{t.overview.chart.spending}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.month}>
                <td>{point.monthLabel}</td>
                <td>{point.incomeAmountLabel}</td>
                <td>{point.spendingAmountLabel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
