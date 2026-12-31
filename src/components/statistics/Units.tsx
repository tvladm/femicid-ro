import type { TriStateCount } from "@/lib/statistics/stats";

/**
 * The marks of the statistics page. One mark is always one documented case
 * (or one victim, where the text says so), so small numbers can be counted
 * instead of read off an axis. Hollow marks are cases where the information
 * was not reported. All marks are decorative for assistive technology: the
 * figure is always printed as text next to them.
 */
export type Tone = "case" | "other" | "context" | "unknown";

const TONE_CLASS: Record<Tone, string> = {
  case: "bg-burgundy",
  other: "bg-mark-other",
  context: "bg-mark-context",
  unknown: "border border-mark-unknown",
};

/** Above this many marks in one row or column, a solid bar is drawn instead. */
const MAX_MARKS = 40;

const marks = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Column of stacked marks, growing upwards. `height` is the space of the largest column. */
export function UnitColumn({ count, max, height, tone = "case" }: { count: number; max: number; height: number; tone?: Tone }) {
  if (count <= 0) return null;
  const unit = Math.min(10, Math.floor(height / Math.max(1, max)));
  if (max > MAX_MARKS || unit < 4) {
    return <span aria-hidden className={`block w-full ${TONE_CLASS[tone]}`} style={{ height: Math.max(2, (count / max) * height) }} />;
  }
  const gap = unit >= 7 ? 2 : 1;
  return (
    <span aria-hidden className="flex w-full flex-col" style={{ gap }}>
      {marks(count).map((i) => (
        <span key={i} className={`block w-full ${TONE_CLASS[tone]}`} style={{ height: unit - gap }} />
      ))}
    </span>
  );
}

/** Row of marks, growing to the right. */
export function UnitRow({ count, max, tone = "case" }: { count: number; max: number; tone?: Tone }) {
  if (count <= 0) return null;
  if (max > MAX_MARKS) {
    return <span aria-hidden className={`block h-3.5 ${TONE_CLASS[tone]}`} style={{ width: `${(count / max) * 100}%`, minWidth: 2 }} />;
  }
  return (
    <span aria-hidden className="flex gap-[2px]">
      {marks(count).map((i) => (
        <span key={i} className={`block h-3.5 shrink-0 ${max > 16 ? "w-[3px] sm:w-[5px]" : "w-[6px] sm:w-[10px]"} ${TONE_CLASS[tone]}`} />
      ))}
    </span>
  );
}

const PITCH = 16;
const SIZE = 12;

/** Every case of the selection as a square: yes, then no, then not reported. */
export function CaseGrid({ value }: { value: TriStateCount }) {
  const columns = value.total > 240 ? 36 : 20;
  const rows = Math.ceil(value.total / columns);
  const square = (i: number, inset: number) => {
    const x = (i % columns) * PITCH + inset;
    const y = Math.floor(i / columns) * PITCH + inset;
    const s = SIZE - 2 * inset;
    return `M${x} ${y}h${s}v${s}h-${s}z`;
  };
  const range = (from: number, to: number, inset = 0) =>
    marks(to - from)
      .map((i) => square(from + i, inset))
      .join("");
  const width = columns * PITCH - (PITCH - SIZE);
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${rows * PITCH - (PITCH - SIZE)}`}
      className="block h-auto w-full"
      style={{ maxWidth: Math.min(width, 380) }}
    >
      <path d={range(0, value.yes)} fill="var(--color-burgundy)" />
      <path d={range(value.yes, value.yes + value.no)} fill="var(--color-mark-other)" />
      <path d={range(value.yes + value.no, value.total, 0.5)} fill="none" stroke="var(--color-mark-unknown)" />
    </svg>
  );
}

/** Explains the marks of one chart. */
export function UnitKey({ items }: { items: { tone: Tone; label: string }[] }) {
  return (
    <ul aria-label="Legendă" className="flex flex-wrap gap-x-5 gap-y-1.5 text-[0.8125rem] text-ink-2">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-2">
          <span aria-hidden className={`block size-2.5 ${TONE_CLASS[i.tone]}`} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
