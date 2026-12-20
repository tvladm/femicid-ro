"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { useElementWidth } from "@/hooks/useElementWidth";
import { CHART_COLORS, columnPath, niceTicks } from "@/lib/statistics/chart";

export interface Column {
  key: string;
  /** Full label for the tooltip and screen readers ("martie 2026"). */
  label: string;
  /** Axis label, or `null` to leave the tick unlabelled. */
  tick: string | null;
  /** `null` = no data yet (drawn as a gap, never as zero). */
  value: number | null;
  partial?: boolean;
  /** Text shown in the tooltip below the value ("4 cazuri"). */
  valueText: string;
  note?: string;
}

interface ColumnChartProps {
  columns: Column[];
  /** Accessible description of the whole chart. */
  label: string;
  height?: number;
}

const MARGIN = { top: 16, right: 4, bottom: 28, left: 30 };
const MAX_COLUMN = 24;

/**
 * Single-series column chart. Hover or keyboard (arrow keys) shows a tooltip
 * for each column; the same values are always available in the table view
 * that accompanies every chart.
 */
export function ColumnChart({ columns, label, height = 240 }: ColumnChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>(720);
  const [active, setActive] = useState<number | null>(null);
  const readoutId = useId();

  const max = Math.max(0, ...columns.map((c) => c.value ?? 0));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];
  const plotW = Math.max(10, width - MARGIN.left - MARGIN.right);
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const band = plotW / Math.max(1, columns.length);
  const colW = Math.max(2, Math.min(MAX_COLUMN, band * 0.62));
  const y = (v: number) => MARGIN.top + plotH - (v / top) * plotH;
  const xCenter = (i: number) => MARGIN.left + band * i + band / 2;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = columns.length - 1;
    let next: number | null = null;
    if (e.key === "ArrowRight") next = active === null ? 0 : Math.min(last, active + 1);
    else if (e.key === "ArrowLeft") next = active === null ? last : Math.max(0, active - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else if (e.key === "Escape") setActive(null);
    if (next !== null) {
      e.preventDefault();
      setActive(next);
    }
  };

  const activeColumn = active !== null ? columns[active] : null;

  return (
    <div
      ref={ref}
      className="relative"
      tabIndex={0}
      role="group"
      aria-label={`${label}. Folosește săgețile stânga și dreapta pentru valori.`}
      aria-describedby={readoutId}
      onKeyDown={onKeyDown}
      onBlur={() => setActive(null)}
      onPointerLeave={() => setActive(null)}
    >
      <svg width={width} height={height} aria-hidden className="block overflow-visible">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(t)} y2={y(t)} stroke={CHART_COLORS.grid} strokeWidth={1} />
            <text x={MARGIN.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={CHART_COLORS.axisText} className="tabular">
              {t}
            </text>
          </g>
        ))}
        {columns.map((c, i) => {
          const cx = xCenter(i);
          const isActive = i === active;
          return (
            <g key={c.key}>
              {c.value !== null && c.value > 0 && (
                <path
                  d={columnPath(cx - colW / 2, y(c.value), colW, y(0) - y(c.value))}
                  fill={c.partial ? CHART_COLORS.accentPartial : CHART_COLORS.accent}
                  opacity={active === null || isActive ? 1 : 0.55}
                />
              )}
              {c.tick && (
                <text
                  x={cx}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize={11}
                  fill={CHART_COLORS.axisText}
                >
                  {c.tick}
                </text>
              )}
              {/* Hit target: the whole band, larger than the mark. */}
              <rect
                x={MARGIN.left + band * i}
                y={MARGIN.top}
                width={band}
                height={plotH}
                fill="transparent"
                onPointerEnter={() => setActive(i)}
                onPointerDown={() => setActive(i)}
              />
            </g>
          );
        })}
        <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(0)} y2={y(0)} stroke={CHART_COLORS.axisText} strokeWidth={1} />
      </svg>

      {activeColumn && active !== null && (
        <div
          className="pointer-events-none absolute z-10 w-max max-w-[14rem] -translate-x-1/2 -translate-y-full rounded-sm border border-line bg-surface px-3 py-2 shadow-float"
          style={{
            left: Math.min(Math.max(xCenter(active), 70), width - 70),
            top: activeColumn.value ? y(activeColumn.value) - 8 : y(0) - 8,
          }}
        >
          <p className="text-[0.9375rem] font-semibold text-ink">{activeColumn.value === null ? "Date indisponibile" : activeColumn.valueText}</p>
          <p className="text-[0.8125rem] text-ink-2">{activeColumn.label}</p>
          {activeColumn.note && <p className="mt-0.5 text-[0.75rem] text-muted">{activeColumn.note}</p>}
        </div>
      )}
      <p id={readoutId} className="sr-only" aria-live="polite">
        {activeColumn
          ? `${activeColumn.label}: ${activeColumn.value === null ? "date indisponibile" : activeColumn.valueText}${activeColumn.note ? `, ${activeColumn.note}` : ""}`
          : ""}
      </p>
    </div>
  );
}
