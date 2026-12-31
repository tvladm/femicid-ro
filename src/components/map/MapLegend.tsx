import { NO_COVERAGE_STYLE, type ColorBin } from "@/lib/map/color-scale";

interface MapLegendProps {
  /** Ends the element ids. */
  id: string;
  /** The same steps the map is drawn with. */
  bins: readonly ColorBin[];
  showNoCoverage: boolean;
}

/** One line under the map: a dot per step. */
export function MapLegend({ id, bins, showNoCoverage }: MapLegendProps) {
  return (
    <figure
      aria-label="Legenda hărții"
      className="flex flex-wrap items-center justify-center gap-x-[1.125rem] gap-y-2.5 text-[0.875rem] leading-5 md:gap-x-6 md:text-[0.9375rem]"
    >
      <figcaption>Cazuri</figcaption>
      <ul className="contents">
        {bins.map((bin) => (
          <li key={bin.label} className="inline-flex items-center gap-2.5">
            <span aria-hidden className="size-[0.9375rem] rounded-full" style={{ backgroundColor: bin.fill }} />
            {bin.label}
          </li>
        ))}
        {showNoCoverage && (
          <li className="inline-flex items-center gap-2.5">
            <svg viewBox="0 0 15 15" aria-hidden className="size-[0.9375rem]">
              <defs>
                <pattern id={`legend-no-coverage-${id}`} width="4.5" height="4.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="4.5" height="4.5" fill={NO_COVERAGE_STYLE.fill} />
                  <line x1="0" y1="0" x2="0" y2="4.5" stroke={NO_COVERAGE_STYLE.hatch} strokeWidth="2.4" />
                </pattern>
              </defs>
              <circle cx="7.5" cy="7.5" r="7.5" fill={`url(#legend-no-coverage-${id})`} />
            </svg>
            {NO_COVERAGE_STYLE.label}
          </li>
        )}
      </ul>
    </figure>
  );
}
