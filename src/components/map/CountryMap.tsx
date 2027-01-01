"use client";

import { memo, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { RegionCode } from "@/lib/geography/countries";
import { NO_COVERAGE_STYLE, getColorBin, type ColorBin } from "@/lib/map/color-scale";
import type { RegionCounts } from "@/lib/statistics/aggregate";
import type { MapCountry } from "./country";

export interface CountryMapProps {
  country: MapCountry;
  counts: RegionCounts;
  bins: readonly ColorBin[];
  noCoverage: ReadonlySet<RegionCode>;
  selected: RegionCode | null;
  /** Accessible label for each region, including its case count. */
  getLabel: (code: RegionCode) => string;
  onSelect: (code: RegionCode, element: SVGElement) => void;
  onHoverChange: (code: RegionCode | null, event?: PointerEvent<SVGElement>) => void;
  onPointerMove: (event: PointerEvent<SVGElement>) => void;
  /** Path element registry, used to anchor the region's window. */
  registerElement: (code: RegionCode, element: SVGPathElement | null) => void;
}

const BORDER = "[stroke-width:1.25px] @min-[35rem]:[stroke-width:2px]";

/** Between the lines of a label, in ems. */
const LINE_HEIGHT = 1.05;

function CountryMapImpl({
  country,
  counts,
  bins,
  noCoverage,
  selected,
  getLabel,
  onSelect,
  onHoverChange,
  onPointerMove,
  registerElement,
}: CountryMapProps) {
  const [hovered, setHovered] = useState<RegionCode | null>(null);
  const [focused, setFocused] = useState<RegionCode | null>(null);
  const { shapes } = country;
  const patternId = `map-no-coverage-${country.key}`;

  const styleOf = (code: RegionCode) => {
    if (noCoverage.has(code)) return { fill: `url(#${patternId})`, labelColor: NO_COVERAGE_STYLE.labelColor };
    return getColorBin(counts[code] ?? 0, bins);
  };

  const enter = (code: RegionCode) => (e: PointerEvent<SVGElement>) => {
    if (e.pointerType !== "mouse") return;
    setHovered(code);
    onHoverChange(code, e);
  };
  const leave = (e: PointerEvent<SVGElement>) => {
    if (e.pointerType !== "mouse") return;
    setHovered(null);
    onHoverChange(null);
  };
  const press = (code: RegionCode) => (e: KeyboardEvent<SVGElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    onSelect(code, e.currentTarget);
  };

  // Drawn on top of the map, so neighbours never cover the outline.
  const outlined = [
    { code: hovered !== selected ? hovered : null, width: 1.75, color: "var(--color-wine)" },
    { code: focused !== selected ? focused : null, width: 3, color: "var(--color-accent)" },
    { code: selected, width: 2.5, color: "var(--color-wine)" },
  ];

  return (
    <div className="@container">
      <svg
        viewBox={`0 0 ${country.width} ${country.height}`}
        className="block h-auto w-full touch-manipulation overflow-visible select-none"
        role="group"
        aria-label={country.text.map}
      >
        <defs>
          <pattern id={patternId} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="9" height="9" fill={NO_COVERAGE_STYLE.fill} />
            <line x1="0" y1="0" x2="0" y2="9" stroke={NO_COVERAGE_STYLE.hatch} strokeWidth="2.4" />
          </pattern>
        </defs>

        {shapes.map((c) => (
          <path
            key={c.code}
            ref={(el) => registerElement(c.code, el)}
            d={c.d}
            data-county={c.code}
            fill={styleOf(c.code).fill}
            stroke="var(--color-page)"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            tabIndex={0}
            role="button"
            aria-label={getLabel(c.code)}
            aria-haspopup="dialog"
            aria-expanded={selected === c.code}
            className={`cursor-pointer outline-none transition-[fill] duration-200 ease-out ${BORDER} ${c.className ?? ""}`}
            onPointerEnter={enter(c.code)}
            onPointerLeave={leave}
            onPointerMove={onPointerMove}
            onClick={(e) => onSelect(c.code, e.currentTarget)}
            onKeyDown={press(c.code)}
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) setFocused(c.code);
            }}
            onBlur={() => setFocused(null)}
          />
        ))}

        <g pointerEvents="none" fill="none" strokeLinejoin="round">
          {outlined.map(({ code, width, color }, i) => {
            const shape = shapes.find((c) => c.code === code);
            if (!shape) return null;
            return (
              <path
                key={i}
                d={shape.d}
                stroke={color}
                strokeWidth={width}
                vectorEffect="non-scaling-stroke"
                className={shape.className}
              />
            );
          })}
        </g>

        <g pointerEvents="none" aria-hidden="true" className={country.textClass}>
          {shapes.map(({ code, label }) => {
            if (!label) return null;
            const { fill, labelColor } = styleOf(code);
            const halo = country.textHalo && {
              stroke: label.outside ? "var(--color-page)" : fill,
              strokeWidth: "0.2em",
              strokeLinejoin: "round" as const,
              paintOrder: "stroke",
            };
            return (
              <text
                key={code}
                y={label.at[1]}
                textAnchor={label.outside ? "start" : "middle"}
                fill={label.outside ? "var(--color-ink)" : labelColor}
                className={`transition-[fill,stroke] duration-200 ${label.className ?? ""}`}
                {...halo}
              >
                {label.lines.map((line, i) => (
                  <tspan key={line} x={label.at[0]} dy={`${i > 0 ? LINE_HEIGHT : (0.35 - ((label.lines.length - 1) * LINE_HEIGHT) / 2).toFixed(3)}em`}>
                    {line}
                  </tspan>
                ))}
              </text>
            );
          })}
        </g>
      </svg>
    </div>
  );
}

export const CountryMap = memo(CountryMapImpl);
