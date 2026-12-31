"use client";

import { COUNTIES_BY_NAME } from "@/lib/geography/counties";
import { ROMANIA_MAP, type CountyShape } from "@/lib/geography/romania-map";
import type { MapCountry, MapShape } from "./country";
import { MapExplorer, type MapExplorerProps } from "./MapExplorer";

/** Radius of the circle that stands for Bucharest, in map units (about 23px across on a laptop). */
const CAPITAL_RADIUS = 15.4;
const CAPITAL_SCALE =
  "origin-center [transform-box:fill-box] scale-[1.72] @min-[26rem]:scale-[1.4] @min-[35rem]:scale-[1.15] @min-[43rem]:scale-100";

function countyShape({ code, d, label }: CountyShape): MapShape {
  if (code !== "IF") return { code, d, label: { text: code, at: label } };
  // Bucharest is drawn on top of Ilfov, so Ilfov has no hole. On a phone there
  // is no room for both Ilfov's code and Bucharest's circle.
  const outer = `M${d.split("M").sort((a, b) => b.length - a.length)[0]}`;
  return { code, d: outer, label: { text: code, at: label, className: "hidden @min-[35rem]:inline" } };
}

/** Bucharest is too small to read or to press at its real size. */
function capitalShape({ code, bounds: [x0, y0, x1, y1] }: CountyShape): MapShape {
  const [cx, cy, r] = [(x0 + x1) / 2, (y0 + y1) / 2, CAPITAL_RADIUS];
  return {
    code,
    d: `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`,
    className: CAPITAL_SCALE,
    label: { text: code, at: [cx, cy] },
  };
}

const ROMANIA: MapCountry = {
  key: "ro",
  name: "România",
  title: ["Femicidul", "în România"],
  titleClass: "text-[2.75rem] sm:text-[3.5rem] lg:text-[4.5rem]",
  regions: COUNTIES_BY_NAME,
  width: ROMANIA_MAP.width,
  height: ROMANIA_MAP.height,
  shapes: [
    ...ROMANIA_MAP.counties.filter((c) => c.code !== "B").map(countyShape),
    ...ROMANIA_MAP.counties.filter((c) => c.code === "B").map(capitalShape),
  ],
  towns: [],
  // About 8.5px on a phone, 12px on a laptop.
  textClass: "text-[25px] @min-[26rem]:text-[21px] @min-[35rem]:text-[18px] @min-[43rem]:text-[16px]",
  mapClass: "lg:mr-0",
  minWidth: "26rem",
  maxHeight: "100svh - var(--header-height) - 7.5rem",
  text: {
    map: "Harta României pe județe. Fiecare județ poate fi selectat pentru a vedea cazurile documentate.",
    choose: "Alege un județ",
    hint: "Selectează un județ pe hartă sau din listă pentru a citi articolele despre fiecare caz.",
    pending: "Abia începem să adunăm cazurile. Harta se va completa treptat.",
  },
};

export function RomaniaExplorer(props: Omit<MapExplorerProps, "country">) {
  return <MapExplorer country={ROMANIA} {...props} />;
}
