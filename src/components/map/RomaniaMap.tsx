"use client";

import { memo, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ROMANIA_MAP, type CountyShape } from "@/lib/geography/map-data";
import type { CountyCode } from "@/lib/geography/counties";
import { NO_COVERAGE_STYLE, getColorBin } from "@/lib/map/color-scale";
import type { CountyCounts } from "@/lib/statistics/aggregate";

export interface RomaniaMapProps {
  counts: CountyCounts;
  noCoverage: ReadonlySet<CountyCode>;
  selected: CountyCode | null;
  /** Accessible label for each county, including its case count. */
  getLabel: (code: CountyCode) => string;
  onSelect: (code: CountyCode, element: SVGElement) => void;
  onHoverChange: (code: CountyCode | null, event?: PointerEvent<SVGElement>) => void;
  onPointerMove: (event: PointerEvent<SVGElement>) => void;
  /** Called once with the path element registry, used to anchor popovers. */
  registerElement: (code: CountyCode, element: SVGPathElement | null) => void;
}

const { width: VIEW_W, height: VIEW_H, outline, counties } = ROMANIA_MAP;
const BUCHAREST = counties.find((c) => c.code === "B")!;

/** Rendered label size in CSS pixels, by rendered map width. */
function labelPixelSize(renderedWidth: number) {
  if (renderedWidth < 480) return 8.5;
  if (renderedWidth < 760) return 10;
  return 11;
}

function RomaniaMapImpl({
  counts,
  noCoverage,
  selected,
  getLabel,
  onSelect,
  onHoverChange,
  onPointerMove,
  registerElement,
}: RomaniaMapProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [renderedWidth, setRenderedWidth] = useState(1000);
  const [hovered, setHovered] = useState<CountyCode | null>(null);
  const [focused, setFocused] = useState<CountyCode | null>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => setRenderedWidth(entry.contentRect.width));
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  // SVG units per CSS pixel: keeps labels and hit targets at a constant screen size.
  const unitsPerPx = VIEW_W / Math.max(renderedWidth, 1);
  const fontSize = labelPixelSize(renderedWidth) * unitsPerPx;
  // Bucharest gets a minimum ~22px-diameter hit target without distorting its boundary.
  const bucharestHitRadius = Math.max(11 * unitsPerPx, 0);
  const [bx0, by0, bx1, by1] = BUCHAREST.bounds;
  const bucharestCenter: [number, number] = [(bx0 + bx1) / 2, (by0 + by1) / 2];
  const bucharestNaturalRadius = Math.min(bx1 - bx0, by1 - by0) / 2;
  const showBucharestHit = bucharestHitRadius > bucharestNaturalRadius;

  const fillFor = (code: CountyCode) =>
    noCoverage.has(code) ? `url(#${NO_COVERAGE_STYLE.patternId})` : getColorBin(counts[code]).fill;

  // Halo in the county's own fill keeps labels legible where they approach borders.
  const haloFor = (code: CountyCode) =>
    noCoverage.has(code) ? NO_COVERAGE_STYLE.fill : getColorBin(counts[code]).fill;

  const labelColorFor = (code: CountyCode) =>
    noCoverage.has(code) ? NO_COVERAGE_STYLE.labelColor : getColorBin(counts[code]).labelColor;

  const handleEnter = (code: CountyCode) => (e: PointerEvent<SVGElement>) => {
    if (e.pointerType !== "mouse") return;
    setHovered(code);
    onHoverChange(code, e);
  };
  const handleLeave = (e: PointerEvent<SVGElement>) => {
    if (e.pointerType !== "mouse") return;
    setHovered(null);
    onHoverChange(null);
  };
  const handleKey = (code: CountyCode) => (e: KeyboardEvent<SVGElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(code, e.currentTarget);
    }
  };

  const shapeOf = (code: CountyCode | null): CountyShape | undefined =>
    code ? counties.find((c) => c.code === code) : undefined;
  const hoverShape = hovered && hovered !== selected ? shapeOf(hovered) : undefined;
  const focusShape = focused && focused !== selected && focused !== hovered ? shapeOf(focused) : undefined;
  const selectedShape = shapeOf(selected);
  const selectedDark = selected ? getColorBin(counts[selected]).dark && !noCoverage.has(selected) : false;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className="block h-auto w-full touch-manipulation select-none"
      role="group"
      aria-label="Harta României pe județe. Fiecare județ poate fi selectat pentru a vedea cazurile documentate."
    >
      <defs>
        <pattern
          id={NO_COVERAGE_STYLE.patternId}
          width={6 * unitsPerPx}
          height={6 * unitsPerPx}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width={6 * unitsPerPx} height={6 * unitsPerPx} fill={NO_COVERAGE_STYLE.fill} />
          <line x1="0" y1="0" x2="0" y2={6 * unitsPerPx} stroke={NO_COVERAGE_STYLE.hatch} strokeWidth={1.4 * unitsPerPx} />
        </pattern>
      </defs>

      <g>
        {counties.map((c) => (
          <path
            key={c.code}
            ref={(el) => registerElement(c.code, el)}
            d={c.d}
            data-county={c.code}
            fill={fillFor(c.code)}
            stroke="#ffffff"
            strokeWidth={1.1}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            tabIndex={0}
            role="button"
            aria-label={getLabel(c.code)}
            aria-haspopup="dialog"
            aria-expanded={selected === c.code}
            className="cursor-pointer outline-none transition-[fill] duration-200 ease-out hover:brightness-[0.96]"
            onPointerEnter={handleEnter(c.code)}
            onPointerLeave={handleLeave}
            onPointerMove={onPointerMove}
            onClick={(e) => onSelect(c.code, e.currentTarget)}
            onKeyDown={handleKey(c.code)}
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) setFocused(c.code);
            }}
            onBlur={() => setFocused(null)}
          />
        ))}
      </g>

      {/* Exterior border keeps pale counties distinct from the page background. */}
      <path d={outline} fill="none" stroke="#cfc8c3" strokeWidth={0.9} vectorEffect="non-scaling-stroke" pointerEvents="none" />

      {/* Highlight overlays (drawn on top so outlines are never hidden by neighbours). */}
      <g pointerEvents="none" fill="none" strokeLinejoin="round">
        {hoverShape && <path d={hoverShape.d} stroke="#1c1c1c" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
        {focusShape && <path d={focusShape.d} stroke="#8b1e3f" strokeWidth={2.25} vectorEffect="non-scaling-stroke" />}
        {selectedShape && (
          <>
            <path d={selectedShape.d} stroke="#ffffff" strokeWidth={4} vectorEffect="non-scaling-stroke" />
            <path
              d={selectedShape.d}
              stroke={selectedDark ? "#1c1c1c" : "#63132d"}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
      </g>

      {/* Enlarged, invisible hit target for the geographically small Bucharest. */}
      {showBucharestHit && (
        <circle
          cx={bucharestCenter[0]}
          cy={bucharestCenter[1]}
          r={bucharestHitRadius}
          fill="transparent"
          data-county="B"
          aria-hidden="true"
          className="cursor-pointer"
          onPointerEnter={handleEnter("B")}
          onPointerLeave={handleLeave}
          onPointerMove={onPointerMove}
          onClick={(e) => onSelect("B", e.currentTarget)}
        />
      )}

      <g pointerEvents="none" aria-hidden="true" textAnchor="middle" fontFamily="var(--font-sans)">
        {counties.map((c) => (
          <text
            key={c.code}
            x={c.label[0]}
            y={c.label[1]}
            dy="0.35em"
            fontSize={fontSize}
            fontWeight={c.code === selected ? 650 : 550}
            letterSpacing="0.02em"
            fill={labelColorFor(c.code)}
            stroke={haloFor(c.code)}
            strokeWidth={2.5 * unitsPerPx}
            strokeLinejoin="round"
            paintOrder="stroke"
            className="transition-[fill,stroke] duration-200"
          >
            {c.code}
          </text>
        ))}
      </g>
    </svg>
  );
}

export const RomaniaMap = memo(RomaniaMapImpl);
