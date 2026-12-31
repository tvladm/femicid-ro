"use client";

import { memo, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { CountyCode } from "@/lib/geography/counties";
import { ROMANIA_MAP, type CountyShape } from "@/lib/geography/map-data";
import { NO_COVERAGE_STYLE, getColorBin, type ColorBin } from "@/lib/map/color-scale";
import type { CountyCounts } from "@/lib/statistics/aggregate";

export interface RomaniaMapProps {
  counts: CountyCounts;
  bins: readonly ColorBin[];
  noCoverage: ReadonlySet<CountyCode>;
  selected: CountyCode | null;
  /** Accessible label for each county, including its case count. */
  getLabel: (code: CountyCode) => string;
  onSelect: (code: CountyCode, element: SVGElement) => void;
  onHoverChange: (code: CountyCode | null, event?: PointerEvent<SVGElement>) => void;
  onPointerMove: (event: PointerEvent<SVGElement>) => void;
  /** Path element registry, used to anchor the county window. */
  registerElement: (code: CountyCode, element: SVGPathElement | null) => void;
}

const { width: VIEW_W, height: VIEW_H } = ROMANIA_MAP;

/** Radius of the circle that stands for Bucharest, in map units (about 23px across on a laptop). */
const CAPITAL_RADIUS = 15.4;

/**
 * What is drawn: Bucharest is too small to read or to press at its real size,
 * so it is a circle on top of Ilfov, which is drawn without its hole.
 */
const SHAPES: CountyShape[] = [
  ...ROMANIA_MAP.counties
    .filter((c) => c.code !== "B")
    .map((c) => (c.code === "IF" ? { ...c, d: `M${c.d.split("M").sort((a, b) => b.length - a.length)[0]}` } : c)),
  ...ROMANIA_MAP.counties.filter((c) => c.code === "B").map(circleShape),
];

function circleShape(c: CountyShape): CountyShape {
  const [x0, y0, x1, y1] = c.bounds;
  const [cx, cy, r] = [(x0 + x1) / 2, (y0 + y1) / 2, CAPITAL_RADIUS];
  return { ...c, d: `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`, label: [cx, cy] };
}

/*
 * Sizes are in map units (the map is 1000 units wide), chosen per width of the
 * map so that codes stay readable: about 8.5px on a phone, 12px on a laptop.
 */
const LABEL_SIZE = "text-[25px] @min-[26rem]:text-[21px] @min-[35rem]:text-[18px] @min-[43rem]:text-[16px]";
const CAPITAL_SCALE =
  "origin-center [transform-box:fill-box] scale-[1.72] @min-[26rem]:scale-[1.4] @min-[35rem]:scale-[1.15] @min-[43rem]:scale-100";
const BORDER = "[stroke-width:1.25px] @min-[35rem]:[stroke-width:2px]";

function RomaniaMapImpl({
  counts,
  bins,
  noCoverage,
  selected,
  getLabel,
  onSelect,
  onHoverChange,
  onPointerMove,
  registerElement,
}: RomaniaMapProps) {
  const [hovered, setHovered] = useState<CountyCode | null>(null);
  const [focused, setFocused] = useState<CountyCode | null>(null);

  const styleOf = (code: CountyCode) => {
    if (noCoverage.has(code)) return { fill: `url(#${NO_COVERAGE_STYLE.patternId})`, labelColor: NO_COVERAGE_STYLE.labelColor };
    return getColorBin(counts[code], bins);
  };

  const enter = (code: CountyCode) => (e: PointerEvent<SVGElement>) => {
    if (e.pointerType !== "mouse") return;
    setHovered(code);
    onHoverChange(code, e);
  };
  const leave = (e: PointerEvent<SVGElement>) => {
    if (e.pointerType !== "mouse") return;
    setHovered(null);
    onHoverChange(null);
  };
  const press = (code: CountyCode) => (e: KeyboardEvent<SVGElement>) => {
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
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="block h-auto w-full touch-manipulation overflow-visible select-none"
        role="group"
        aria-label="Harta României pe județe. Fiecare județ poate fi selectat pentru a vedea cazurile documentate."
      >
        <defs>
          <pattern id={NO_COVERAGE_STYLE.patternId} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="9" height="9" fill={NO_COVERAGE_STYLE.fill} />
            <line x1="0" y1="0" x2="0" y2="9" stroke={NO_COVERAGE_STYLE.hatch} strokeWidth="2.4" />
          </pattern>
        </defs>

        {SHAPES.map((c) => (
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
            className={`cursor-pointer outline-none transition-[fill] duration-200 ease-out ${BORDER} ${c.code === "B" ? CAPITAL_SCALE : ""}`}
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
            const shape = SHAPES.find((c) => c.code === code);
            if (!shape) return null;
            return (
              <path
                key={i}
                d={shape.d}
                stroke={color}
                strokeWidth={width}
                vectorEffect="non-scaling-stroke"
                className={shape.code === "B" ? CAPITAL_SCALE : undefined}
              />
            );
          })}
        </g>

        <g pointerEvents="none" aria-hidden="true" textAnchor="middle" fontWeight={700} className={LABEL_SIZE}>
          {SHAPES.map((c) => (
            <text
              key={c.code}
              x={c.label[0]}
              y={c.label[1]}
              dy="0.35em"
              fill={styleOf(c.code).labelColor}
              // On a phone there is no room for both Ilfov's code and Bucharest's circle.
              className={`transition-[fill] duration-200 ${c.code === "IF" ? "hidden @min-[35rem]:inline" : ""}`}
            >
              {c.code}
            </text>
          ))}
        </g>
      </svg>
    </div>
  );
}

export const RomaniaMap = memo(RomaniaMapImpl);
