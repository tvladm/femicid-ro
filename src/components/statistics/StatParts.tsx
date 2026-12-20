import type { ReactNode } from "react";
import { CHART_COLORS } from "@/lib/statistics/chart";

// ---------------------------------------------------------------------------
// Horizontal bar list (HTML; scales with the text, wraps on small screens)
// ---------------------------------------------------------------------------

export interface BarRow {
  key: string;
  label: string;
  /** Bar length; `null` draws no bar (suppressed or unavailable values). */
  value: number | null;
  /** What is printed at the bar end ("12", "1–2"). */
  display: string;
  tone?: "accent" | "context" | "unknown";
  /** Extra description for screen readers and the tooltip. */
  description?: string;
}

const TONE: Record<NonNullable<BarRow["tone"]>, string> = {
  accent: CHART_COLORS.accent,
  context: CHART_COLORS.context,
  unknown: CHART_COLORS.unknown,
};

export function BarList({ rows, max, labelWidth = "11rem", label }: { rows: BarRow[]; max?: number; labelWidth?: string; label: string }) {
  const scale = max ?? Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <ul aria-label={label} className="space-y-1.5" style={{ ["--bar-label" as string]: labelWidth }}>
      {rows.map((r) => (
        <li
          key={r.key}
          className="grid grid-cols-[minmax(0,min(var(--bar-label),42%))_minmax(0,1fr)] items-center gap-x-3 text-[0.875rem]"
          title={r.description}
        >
          <span className="text-right leading-snug text-ink-2">{r.label}</span>
          <span className="flex min-h-6 items-center gap-2">
            {r.value !== null && r.value > 0 && (
              <span
                aria-hidden
                className="block h-3 shrink-0 rounded-r-[4px]"
                style={{
                  width: `calc((100% - 3.5rem) * ${Math.max(0.006, r.value / scale)})`,
                  background: TONE[r.tone ?? "accent"],
                }}
              />
            )}
            <span className="tabular shrink-0 text-ink">{r.display}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Yes / no / unknown rows (thin segmented bar with the figures beside it)
// ---------------------------------------------------------------------------

export function TriStateLegend() {
  const items = [
    { label: "Da", color: CHART_COLORS.accent },
    { label: "Nu", color: CHART_COLORS.context },
    { label: "Informație indisponibilă", color: CHART_COLORS.unknown },
  ];
  return (
    <ul aria-label="Legendă" className="flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-ink-2">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-2">
          <span aria-hidden className="block size-2.5 rounded-[2px]" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export function TriStateRow({
  label,
  yes,
  no,
  unknown,
  display,
  summary,
}: {
  label: string;
  yes: number;
  no: number;
  unknown: number;
  /** Counts as printed (after small-group suppression). */
  display: { yes: string; no: string; unknown: string };
  /** Sentence with the share and its denominator. */
  summary: string;
}) {
  const total = yes + no + unknown;
  const parts = [
    { key: "yes", n: yes, color: CHART_COLORS.accent },
    { key: "no", n: no, color: CHART_COLORS.context },
    { key: "unknown", n: unknown, color: CHART_COLORS.unknown },
  ].filter((p) => p.n > 0);
  return (
    <div className="border-t border-line py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h4 className="text-[0.9375rem] font-medium text-ink">{label}</h4>
        <p className="tabular text-[0.8125rem] text-ink-2">
          Da {display.yes} · Nu {display.no} · Indisponibil {display.unknown}
        </p>
      </div>
      {total > 0 && (
        <div aria-hidden className="mt-2.5 flex h-2 gap-[2px]">
          {parts.map((p) => (
            <span key={p.key} className="block h-2 rounded-full" style={{ flexGrow: p.n, flexBasis: 0, background: p.color }} />
          ))}
        </div>
      )}
      <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">{summary}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Table view (text alternative for every chart)
// ---------------------------------------------------------------------------

export function TableView({
  caption,
  headers,
  rows,
}: {
  caption: string;
  headers: string[];
  rows: (string | number)[][];
}) {
  return (
    <details className="group mt-4">
      <summary className="inline-flex cursor-pointer items-center gap-1.5 rounded-xs text-[0.8125rem] font-medium text-ink-2 select-none hover:text-ink">
        <span className="group-open:hidden">Vezi datele ca tabel</span>
        <span className="hidden group-open:inline">Ascunde tabelul</span>
      </summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[20rem] border-collapse text-left text-[0.8125rem]">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line-strong">
              {headers.map((h, i) => (
                <th key={h} scope="col" className={`py-2 pr-4 font-medium text-ink ${i > 0 ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r[0])} className="border-b border-line">
                {r.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row" className="py-1.5 pr-4 font-normal text-ink-2">
                      {cell}
                    </th>
                  ) : (
                    <td key={i} className="tabular py-1.5 pr-4 text-right text-ink">
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

// ---------------------------------------------------------------------------
// Section frame
// ---------------------------------------------------------------------------

export function StatSection({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="border-t border-line pt-10 pb-4 sm:pt-12">
      <h2 id={id} className="font-serif text-[1.75rem] leading-tight font-normal tracking-[-0.015em] text-ink sm:text-[2rem]">
        {title}
      </h2>
      {intro && <div className="mt-3 max-w-[46rem] text-[0.9375rem] leading-relaxed text-ink-2">{intro}</div>}
      <div className="mt-7">{children}</div>
    </section>
  );
}

export function ChartBlock({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <figure className="min-w-0">
      <figcaption className="mb-4">
        <h3 className="text-[1rem] font-medium text-ink">{title}</h3>
        {note && <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted">{note}</p>}
      </figcaption>
      {children}
    </figure>
  );
}
