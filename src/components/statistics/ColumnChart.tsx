import Link from "next/link";
import type { ChartScale } from "@/lib/statistics/chart";
import { MARK_CLASS, type Mark } from "./marks";

interface ColumnChartProps {
  /** Accessible name of the chart. */
  label: string;
  marks: Mark[];
  scale: ChartScale;
  /** Lower columns, for several charts under each other. */
  short?: boolean;
}

/**
 * Columns with a round top and the value printed above them, on faint grid
 * lines. The link to the cases covers the whole column (value, bar and label)
 * and names the month in full, which the short label below cannot.
 */
export function ColumnChart({ label, marks, scale, short = false }: ColumnChartProps) {
  const lines = Array.from({ length: Math.round(scale.domain / scale.step) }, (_, i) => (i + 1) * scale.step);
  return (
    <div
      className={`relative [--head:1.625rem] md:[--head:1.875rem] ${
        short ? "[--plot:7rem] md:[--plot:7.5rem]" : "[--plot:10rem] md:[--plot:12.1875rem]"
      }`}
    >
      <div aria-hidden className="absolute inset-x-0 top-[var(--head)] h-[var(--plot)]">
        {lines.map((v) => (
          <span key={v} className="absolute inset-x-0 h-px bg-grid" style={{ top: `${(1 - v / scale.domain) * 100}%` }} />
        ))}
      </div>
      <ol aria-label={label} className="relative grid" style={{ gridTemplateColumns: `repeat(${marks.length}, minmax(0, 1fr))` }}>
        {marks.map((m) => (
          <li key={m.key} className={`relative min-w-0 ${m.href ? "group/mark" : ""}`}>
            {m.href ? (
              <Link href={m.href} prefetch={false} aria-label={`${m.description}. Vezi cazurile`} className="absolute inset-0 rounded-sm focus-visible:rounded-sm" />
            ) : (
              <span className="sr-only">{m.description}</span>
            )}
            <ColumnBody mark={m} domain={scale.domain} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function ColumnBody({ mark: m, domain }: { mark: Mark; domain: number }) {
  return (
    <span aria-hidden className="pointer-events-none block">
      <span className="flex h-[calc(var(--head)+var(--plot))] flex-col items-center justify-end">
        <span
          className={`tabular mb-0.5 rounded-xs bg-page px-1 text-[0.875rem] leading-5 md:mb-[0.3125rem] md:text-[1.125rem] md:leading-6 ${
            m.count > 0 ? "font-bold" : "text-muted"
          }`}
        >
          {m.value}
        </span>
        {m.drawn && m.count > 0 && (
          <span
            className={`block w-[62%] max-w-[2.5625rem] rounded-t-[1.28rem] rounded-b-[0.25rem] transition-[height,background-color] duration-300 ${MARK_CLASS[m.tone]}`}
            style={{ height: `calc(var(--plot) * ${m.count / domain})` }}
          />
        )}
      </span>
      <span className="mt-2 block text-center text-[0.75rem] leading-5 text-ink-2 md:mt-[0.6875rem] md:text-[1rem] md:leading-6">{m.label}</span>
    </span>
  );
}
