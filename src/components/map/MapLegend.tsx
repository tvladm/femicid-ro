import { CASE_COLOR_BINS, NO_COVERAGE_STYLE } from "@/lib/map/color-scale";

interface MapLegendProps {
  showNoCoverage: boolean;
}

/** Compact horizontal legend generated from the same scale as the map fills. */
export function MapLegend({ showNoCoverage }: MapLegendProps) {
  return (
    <figure className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Legenda hărții">
      <figcaption className="text-[0.8125rem] text-ink-2">Cazuri documentate</figcaption>
      <ul className="flex items-center">
        {CASE_COLOR_BINS.map((bin) => (
          <li key={bin.label} className="flex flex-col items-center">
            <span
              className="block h-2.5 w-9 border-r border-white sm:w-10"
              style={{ backgroundColor: bin.fill }}
              aria-hidden="true"
            />
            <span className="tabular mt-1 text-[0.75rem] leading-none text-ink-2">{bin.label}</span>
          </li>
        ))}
      </ul>
      {showNoCoverage && (
        <div className="flex items-center gap-2">
          <svg width="22" height="10" aria-hidden="true" className="block">
            <defs>
              <pattern id="legend-no-coverage" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="5" height="5" fill={NO_COVERAGE_STYLE.fill} />
                <line x1="0" y1="0" x2="0" y2="5" stroke={NO_COVERAGE_STYLE.hatch} strokeWidth="1.4" />
              </pattern>
            </defs>
            <rect width="22" height="10" fill="url(#legend-no-coverage)" />
          </svg>
          <span className="text-[0.75rem] text-ink-2">{NO_COVERAGE_STYLE.label}</span>
        </div>
      )}
    </figure>
  );
}
