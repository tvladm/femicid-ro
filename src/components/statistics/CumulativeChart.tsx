"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useElementWidth } from "@/hooks/useElementWidth";
import { CHART_COLORS, MONTH_ABBREVIATIONS, niceTicks } from "@/lib/statistics/chart";
import { ROMANIAN_MONTHS } from "@/lib/formatting/dates";
import { CASE_NOUN, formatQuantity } from "@/lib/formatting/plural";
import type { CumulativeSeries } from "@/lib/statistics/stats";

interface CumulativeChartProps {
  series: CumulativeSeries[];
  /** Year drawn in the accent colour; the others are context. */
  emphasisYear: number;
  label: string;
  height?: number;
}

const MARGIN = { top: 16, right: 16, bottom: 28, left: 34 };
const CONTEXT_COLORS = [CHART_COLORS.context, CHART_COLORS.unknown];

function colorFor(year: number, emphasisYear: number, contextIndex: number): string {
  return year === emphasisYear ? CHART_COLORS.accent : CONTEXT_COLORS[Math.min(contextIndex, CONTEXT_COLORS.length - 1)];
}

/**
 * Running yearly totals by month: one line per year, the emphasised year in
 * the accent colour, earlier years in grays. A crosshair (pointer or arrow
 * keys) reads every year at the selected month.
 */
export function CumulativeChart({ series, emphasisYear, label, height = 260 }: CumulativeChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>(720);
  const [month, setMonth] = useState<number | null>(null);
  const readoutId = useId();

  const ordered = [...series].sort((a, b) => b.year - a.year);
  let ctx = 0;
  const colored = ordered.map((s) => ({ ...s, color: colorFor(s.year, emphasisYear, s.year === emphasisYear ? 0 : ctx++) }));

  const max = Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];
  const plotW = Math.max(10, width - MARGIN.left - MARGIN.right);
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const x = (i: number) => MARGIN.left + (plotW * i) / 11;
  const y = (v: number) => MARGIN.top + plotH - (v / top) * plotH;

  const pathFor = (values: (number | null)[]) =>
    values
      .map((v, i) => (v === null ? null : `${x(i)},${y(v)}`))
      .filter(Boolean)
      .map((p, i) => `${i === 0 ? "M" : "L"}${p}`)
      .join(" ");

  const onPointerMove = (e: PointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - rect.left) / rect.width) * 11);
    setMonth(Math.min(11, Math.max(0, i)));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (e.key === "ArrowRight") next = month === null ? 0 : Math.min(11, month + 1);
    else if (e.key === "ArrowLeft") next = month === null ? 11 : Math.max(0, month - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = 11;
    else if (e.key === "Escape") setMonth(null);
    if (next !== null) {
      e.preventDefault();
      setMonth(next);
    }
  };

  const readout =
    month === null
      ? ""
      : `Sfârșitul lunii ${ROMANIAN_MONTHS[month]}: ` +
        colored
          .map((s) => `${s.year}: ${s.values[month] === null ? "date indisponibile" : formatQuantity(s.values[month]!, CASE_NOUN)}`)
          .join("; ");

  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-ink-2" aria-label="Legendă">
        {colored.map((s) => (
          <li key={s.year} className="flex items-center gap-2">
            <svg width="18" height="8" aria-hidden>
              <line x1="1" x2="17" y1="4" y2="4" stroke={s.color} strokeWidth={2} strokeLinecap="round" />
            </svg>
            {s.year}
          </li>
        ))}
      </ul>
      <div
        ref={ref}
        className="relative"
        tabIndex={0}
        role="group"
        aria-label={`${label}. Folosește săgețile stânga și dreapta pentru valori.`}
        aria-describedby={readoutId}
        onKeyDown={onKeyDown}
        onBlur={() => setMonth(null)}
      >
        <svg width={width} height={height} aria-hidden className="block overflow-visible">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(t)} y2={y(t)} stroke={CHART_COLORS.grid} />
              <text x={MARGIN.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={CHART_COLORS.axisText}>
                {t}
              </text>
            </g>
          ))}
          {MONTH_ABBREVIATIONS.map((m, i) =>
            width >= 420 || i % 2 === 0 ? (
              <text key={m} x={x(i)} y={height - 8} textAnchor="middle" fontSize={11} fill={CHART_COLORS.axisText}>
                {m}
              </text>
            ) : null,
          )}
          {month !== null && <line x1={x(month)} x2={x(month)} y1={MARGIN.top} y2={y(0)} stroke={CHART_COLORS.axisText} strokeWidth={1} />}
          {/* Context years first, so the emphasised line is drawn on top. */}
          {[...colored].reverse().map((s) => {
            const lastIndex = s.values.reduce<number>((acc, v, i) => (v !== null ? i : acc), -1);
            return (
              <g key={s.year}>
                <path d={pathFor(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {lastIndex >= 0 && (
                  <circle cx={x(lastIndex)} cy={y(s.values[lastIndex]!)} r={4} fill={s.color} stroke={CHART_COLORS.surface} strokeWidth={2} />
                )}
                {month !== null && s.values[month] !== null && (
                  <circle cx={x(month)} cy={y(s.values[month]!)} r={4} fill={s.color} stroke={CHART_COLORS.surface} strokeWidth={2} />
                )}
              </g>
            );
          })}
          <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(0)} y2={y(0)} stroke={CHART_COLORS.axisText} />
          <rect
            x={MARGIN.left - 10}
            y={MARGIN.top}
            width={plotW + 20}
            height={plotH}
            fill="transparent"
            onPointerMove={onPointerMove}
            onPointerDown={onPointerMove}
            onPointerLeave={() => setMonth(null)}
          />
        </svg>
        {month !== null && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-max rounded-sm border border-line bg-surface px-3 py-2 shadow-float"
            style={x(month) > width / 2 ? { right: width - x(month) + 12 } : { left: x(month) + 12 }}
          >
            <p className="text-[0.75rem] text-muted">Total la sfârșitul lunii {ROMANIAN_MONTHS[month]}</p>
            <ul className="mt-1 space-y-0.5">
              {colored.map((s) => (
                <li key={s.year} className="flex items-center gap-2 text-[0.8125rem]">
                  <svg width="12" height="6" aria-hidden>
                    <line x1="1" x2="11" y1="3" y2="3" stroke={s.color} strokeWidth={2} strokeLinecap="round" />
                  </svg>
                  <span className="tabular font-semibold text-ink">{s.values[month] ?? "—"}</span>
                  <span className="text-ink-2">{s.year}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p id={readoutId} className="sr-only" aria-live="polite">
          {readout}
        </p>
      </div>
    </div>
  );
}
